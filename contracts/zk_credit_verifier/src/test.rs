#![cfg(test)]

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{testutils::{Address as _, Ledger}, Address, Bytes, BytesN, Env, String};

fn setup_test() -> (Env, Address, ZkCreditVerifierContractClient<'static>) {
    let env = Env::default();
    env.mock_all_auths();

    let admin = Address::generate(&env);
    let contract_id = env.register(ZkCreditVerifierContract, (&admin,));
    let client = ZkCreditVerifierContractClient::new(&env, &contract_id);

    (env, admin, client)
}

// ─── Provider helpers ─────────────────────────────────────────────────────────

/// A deterministic Ed25519 provider key.
fn signing_key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}

fn public_key(env: &Env, key: &SigningKey) -> BytesN<32> {
    BytesN::from_array(env, &key.verifying_key().to_bytes())
}

/// SHA-256 of the provider's public key — the value the admin registers.
fn public_key_hash(env: &Env, key: &SigningKey) -> BytesN<32> {
    let pk = Bytes::from(public_key(env, key));
    env.crypto().sha256(&pk).to_bytes()
}

fn register(
    env: &Env,
    client: &ZkCreditVerifierContractClient,
    admin: &Address,
    provider_id: &String,
    key: &SigningKey,
) {
    client.register_provider(admin, provider_id, &public_key_hash(env, key));
}

/// A payload with an all-zero signature, presenting `key` as the provider key.
fn unsigned_payload(
    env: &Env,
    provider_id: &String,
    key: &SigningKey,
    nullifier_seed: u8,
    min_score_threshold: u32,
    target_tier: u32,
) -> ZkProofPayload {
    ZkProofPayload {
        nullifier: BytesN::from_array(env, &[nullifier_seed; 32]),
        proof_bytes: BytesN::from_array(env, &[0u8; 64]),
        provider_public_key: public_key(env, key),
        min_score_threshold,
        target_tier,
        provider_id: provider_id.clone(),
        expiration: env.ledger().timestamp() + 3600,
    }
}

/// Sign `payload` for `borrower` with `key`, as an off-chain provider would.
fn sign(
    env: &Env,
    client: &ZkCreditVerifierContractClient,
    borrower: &Address,
    payload: &ZkProofPayload,
    key: &SigningKey,
) -> ZkProofPayload {
    let digest = client.proof_digest(borrower, payload);
    let signature = key.sign(&digest.to_array()).to_bytes();
    let mut signed = payload.clone();
    signed.proof_bytes = BytesN::from_array(env, &signature);
    signed
}

/// Assert that a rejected proof left no trace: nullifier unspent, no record.
fn assert_nothing_recorded(
    client: &ZkCreditVerifierContractClient,
    borrower: &Address,
    payload: &ZkProofPayload,
) {
    assert!(!client.is_nullifier_used(&payload.nullifier));
    assert_eq!(client.get_total_verifications(), 0);
    assert!(client.try_get_borrower_record(borrower).is_err());
}

// ─── Happy path ───────────────────────────────────────────────────────────────

#[test]
fn test_initialize_and_register_provider() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let pubkey_hash = BytesN::from_array(&env, &[7u8; 32]);

    assert!(!client.is_provider_registered(&provider_id));

    client.register_provider(&admin, &provider_id, &pubkey_hash);
    assert!(client.is_provider_registered(&provider_id));
    assert_eq!(client.get_total_verifications(), 0);
}

#[test]
fn test_verify_credit_proof_success() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let key = signing_key(1);
    register(&env, &client, &admin, &provider_id, &key);

    let borrower = Address::generate(&env);
    let payload = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &key, 9, 750, 3), // Gold
        &key,
    );
    let nullifier = payload.nullifier.clone();

    assert!(!client.is_nullifier_used(&nullifier));

    let record = client.verify_credit_proof(&borrower, &payload);

    assert_eq!(record.borrower, borrower);
    assert_eq!(record.min_score_threshold, 750);
    assert_eq!(record.tier_granted, 3);
    assert_eq!(record.nullifier, nullifier);
    assert!(client.is_nullifier_used(&nullifier));
    assert_eq!(client.get_total_verifications(), 1);

    let stored = client.get_borrower_record(&borrower);
    assert_eq!(stored.tier_granted, 3);
}

#[test]
#[should_panic(expected = "Nullifier already spent")]
fn test_nullifier_reuse_panics() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "PolygonID-Experian");
    let key = signing_key(2);
    register(&env, &client, &admin, &provider_id, &key);

    let borrower = Address::generate(&env);
    let payload = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &key, 5, 800, 4),
        &key,
    );

    client.verify_credit_proof(&borrower, &payload);

    // Second call with same nullifier should panic
    client.verify_credit_proof(&borrower, &payload);
}

#[test]
#[should_panic(expected = "ZK Proof has expired")]
fn test_expired_proof_panics() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let key = signing_key(3);
    register(&env, &client, &admin, &provider_id, &key);

    let borrower = Address::generate(&env);
    env.ledger().set_timestamp(1_000_000_000);
    let mut payload = unsigned_payload(&env, &provider_id, &key, 4, 700, 2);
    payload.expiration = env.ledger().timestamp() - 10; // Expired
    let payload = sign(&env, &client, &borrower, &payload, &key);

    client.verify_credit_proof(&borrower, &payload);
}

#[test]
#[should_panic(expected = "Unregistered ZK proof provider")]
fn test_unregistered_provider_panics() {
    let (env, _admin, client) = setup_test();

    let provider_id = String::from_str(&env, "UnknownProvider");
    let key = signing_key(12);
    let borrower = Address::generate(&env);
    let payload = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &key, 12, 700, 2),
        &key,
    );

    client.verify_credit_proof(&borrower, &payload);
}

// ─── Forged / improperly signed proofs (Issue #336) ───────────────────────────

/// The original exploit: an all-zero signature.
#[test]
fn test_invalid_zero_proof_bytes_rejected() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let key = signing_key(4);
    register(&env, &client, &admin, &provider_id, &key);

    let borrower = Address::generate(&env);
    let payload = unsigned_payload(&env, &provider_id, &key, 14, 700, 2);

    assert!(client.try_verify_credit_proof(&borrower, &payload).is_err());
    assert_nothing_recorded(&client, &borrower, &payload);
}

/// The original exploit: any non-zero 64 bytes used to be accepted.
#[test]
fn test_arbitrary_non_zero_proof_bytes_rejected() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let key = signing_key(4);
    register(&env, &client, &admin, &provider_id, &key);

    let borrower = Address::generate(&env);
    let mut payload = unsigned_payload(&env, &provider_id, &key, 15, 800, 4);
    let mut forged = [0u8; 64];
    forged[0] = 0xab;
    forged[63] = 0xcd;
    payload.proof_bytes = BytesN::from_array(&env, &forged);

    assert!(client.try_verify_credit_proof(&borrower, &payload).is_err());
    assert_nothing_recorded(&client, &borrower, &payload);
}

/// An attacker presenting their own key (validly self-signed) is rejected
/// because it is not the key registered for the provider.
#[test]
#[should_panic(expected = "Provider public key does not match registered key hash")]
fn test_unregistered_key_rejected_even_with_valid_signature() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    register(&env, &client, &admin, &provider_id, &signing_key(5));

    let attacker_key = signing_key(66);
    let borrower = Address::generate(&env);
    let payload = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &attacker_key, 16, 800, 4),
        &attacker_key,
    );

    client.verify_credit_proof(&borrower, &payload);
}

/// An attacker presenting the registered provider key but signing with
/// their own key fails signature verification.
#[test]
fn test_signature_by_wrong_key_rejected() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let provider_key = signing_key(6);
    register(&env, &client, &admin, &provider_id, &provider_key);

    let borrower = Address::generate(&env);
    let payload = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &provider_key, 17, 800, 4),
        &signing_key(66),
    );

    assert!(client.try_verify_credit_proof(&borrower, &payload).is_err());
    assert_nothing_recorded(&client, &borrower, &payload);
}

/// A genuine Silver attestation cannot be upgraded to Platinum, nor have its
/// score threshold, expiry or nullifier changed, after signing.
#[test]
fn test_tampered_fields_invalidate_signature() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let key = signing_key(7);
    register(&env, &client, &admin, &provider_id, &key);

    let borrower = Address::generate(&env);
    let genuine = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &key, 18, 700, 2),
        &key,
    );

    let mut tier = genuine.clone();
    tier.target_tier = 4;
    let mut score = genuine.clone();
    score.min_score_threshold = 850;
    let mut expiry = genuine.clone();
    expiry.expiration += 365 * 86_400;
    let mut nullifier = genuine.clone();
    nullifier.nullifier = BytesN::from_array(&env, &[19u8; 32]);

    for tampered in [tier, score, expiry, nullifier] {
        assert!(client.try_verify_credit_proof(&borrower, &tampered).is_err());
        assert_nothing_recorded(&client, &borrower, &tampered);
    }

    // The untampered proof still verifies.
    assert_eq!(client.verify_credit_proof(&borrower, &genuine).tier_granted, 2);
}

/// A proof signed for one borrower cannot be used by another.
#[test]
fn test_proof_cannot_be_transferred_to_another_borrower() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let key = signing_key(8);
    register(&env, &client, &admin, &provider_id, &key);

    let victim = Address::generate(&env);
    let thief = Address::generate(&env);
    let payload = sign(
        &env,
        &client,
        &victim,
        &unsigned_payload(&env, &provider_id, &key, 20, 800, 4),
        &key,
    );

    assert!(client.try_verify_credit_proof(&thief, &payload).is_err());
    assert_nothing_recorded(&client, &thief, &payload);
}

/// A proof signed by provider A cannot be relabelled as coming from
/// provider B, even when both are registered.
#[test]
fn test_proof_cannot_be_relabelled_to_another_provider() {
    let (env, admin, client) = setup_test();

    let provider_a = String::from_str(&env, "zkTLS-Bank");
    let provider_b = String::from_str(&env, "PolygonID-Experian");
    let key_a = signing_key(9);
    let key_b = signing_key(10);
    register(&env, &client, &admin, &provider_a, &key_a);
    register(&env, &client, &admin, &provider_b, &key_b);

    let borrower = Address::generate(&env);
    let mut payload = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_a, &key_a, 21, 800, 4),
        &key_a,
    );
    payload.provider_id = provider_b;

    assert!(client.try_verify_credit_proof(&borrower, &payload).is_err());
    assert_nothing_recorded(&client, &borrower, &payload);
}

/// A proof signed for one verifier deployment does not verify on another.
#[test]
fn test_proof_bound_to_verifier_contract() {
    let (env, admin, client) = setup_test();
    let other_id = env.register(ZkCreditVerifierContract, (&admin,));
    let other = ZkCreditVerifierContractClient::new(&env, &other_id);

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let key = signing_key(11);
    register(&env, &client, &admin, &provider_id, &key);
    register(&env, &other, &admin, &provider_id, &key);

    let borrower = Address::generate(&env);
    let unsigned = unsigned_payload(&env, &provider_id, &key, 22, 800, 4);
    assert_ne!(
        client.proof_digest(&borrower, &unsigned),
        other.proof_digest(&borrower, &unsigned)
    );

    let payload = sign(&env, &client, &borrower, &unsigned, &key);
    assert!(other.try_verify_credit_proof(&borrower, &payload).is_err());
    assert_nothing_recorded(&other, &borrower, &payload);
}

/// Re-registering a provider rotates its key: proofs signed with the old
/// key stop verifying, proofs signed with the new key are accepted.
#[test]
fn test_key_rotation_revokes_old_key() {
    let (env, admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let old_key = signing_key(12);
    let new_key = signing_key(13);
    register(&env, &client, &admin, &provider_id, &old_key);

    let borrower = Address::generate(&env);
    let old_proof = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &old_key, 23, 800, 4),
        &old_key,
    );

    register(&env, &client, &admin, &provider_id, &new_key);
    assert!(client.try_verify_credit_proof(&borrower, &old_proof).is_err());
    assert_nothing_recorded(&client, &borrower, &old_proof);

    let new_proof = sign(
        &env,
        &client,
        &borrower,
        &unsigned_payload(&env, &provider_id, &new_key, 23, 800, 4),
        &new_key,
    );
    assert_eq!(client.verify_credit_proof(&borrower, &new_proof).tier_granted, 4);
}

/// The digest ignores the signature and presented key, so a provider can
/// compute it before signing.
#[test]
fn test_proof_digest_ignores_signature_and_key_fields() {
    let (env, _admin, client) = setup_test();

    let provider_id = String::from_str(&env, "zkTLS-Bank");
    let borrower = Address::generate(&env);
    let a = unsigned_payload(&env, &provider_id, &signing_key(14), 24, 800, 4);
    let mut b = unsigned_payload(&env, &provider_id, &signing_key(15), 24, 800, 4);
    b.proof_bytes = BytesN::from_array(&env, &[0xffu8; 64]);

    assert_eq!(
        client.proof_digest(&borrower, &a),
        client.proof_digest(&borrower, &b)
    );
}

/// Issue #352: initialization runs in the Soroban constructor, atomically with
/// deployment. There is no `initialize` entrypoint left to front-run, and the
/// constructor cannot be re-invoked on the live contract to seize admin rights.
#[test]
fn test_constructor_initializes_and_cannot_be_reinvoked() {
    use soroban_sdk::{IntoVal, Symbol};
    let (env, admin, client) = setup_test();
    assert_eq!(client.get_admin(), admin);
    let attacker = Address::generate(&env);
    let args: soroban_sdk::Vec<soroban_sdk::Val> = soroban_sdk::vec![
        &env,
        attacker.into_val(&env),
    ];
    for name in ["initialize", "__constructor"] {
        let res = env.try_invoke_contract::<(), soroban_sdk::Error>(
            &client.address,
            &Symbol::new(&env, name),
            args.clone(),
        );
        assert!(res.is_err(), "{name} must not be callable after deployment");
    }
    assert_eq!(client.get_admin(), admin);
}


// BN254 generator in the host's uncompressed Ethereum encoding.
fn g2_generator(env: &Env) -> BytesN<128> {
    BytesN::from_array(env, &[
        0x19, 0x8e, 0x93, 0x93, 0x92, 0x0d, 0x48, 0x3a, 0x72, 0x60, 0xbf, 0xb7, 0x31, 0xfb, 0x5d, 0x25,
        0xf1, 0xaa, 0x49, 0x33, 0x35, 0xa9, 0xe7, 0x12, 0x97, 0xe4, 0x85, 0xb7, 0xae, 0xf3, 0x12, 0xc2,
        0x18, 0x00, 0xde, 0xef, 0x12, 0x1f, 0x1e, 0x76, 0x42, 0x6a, 0x00, 0x66, 0x5e, 0x5c, 0x44, 0x79,
        0x67, 0x43, 0x22, 0xd4, 0xf7, 0x5e, 0xda, 0xdd, 0x46, 0xde, 0xbd, 0x5c, 0xd9, 0x92, 0xf6, 0xed,
        0x09, 0x06, 0x89, 0xd0, 0x58, 0x5f, 0xf0, 0x75, 0xec, 0x9e, 0x99, 0xad, 0x69, 0x0c, 0x33, 0x95,
        0xbc, 0x4b, 0x31, 0x33, 0x70, 0xb3, 0x8e, 0xf3, 0x55, 0xac, 0xda, 0xdc, 0xd1, 0x22, 0x97, 0x5b,
        0x12, 0xc8, 0x5e, 0xa5, 0xdb, 0x8c, 0x6d, 0xeb, 0x4a, 0xab, 0x71, 0x80, 0x8d, 0xcb, 0x40, 0x8f,
        0xe3, 0xd1, 0xe7, 0x69, 0x0c, 0x43, 0xd3, 0x7b, 0x4c, 0xe6, 0xcc, 0x01, 0x66, 0xfa, 0x7d, 0xaa,
    ])
}

fn scalar(env: &Env, n: u32) -> soroban_sdk::crypto::bn254::Bn254Fr {
    soroban_sdk::crypto::bn254::Bn254Fr::from_u256(soroban_sdk::U256::from_u32(env, n))
}

fn g1_multiple(
    env: &Env,
    amount: &soroban_sdk::crypto::bn254::Bn254Fr,
) -> BytesN<64> {
    use soroban_sdk::crypto::bn254::Bn254G1Affine;

    let mut generator = [0; 64];
    generator[31] = 1;
    generator[63] = 2;
    env.crypto()
        .bn254()
        .g1_mul(&Bn254G1Affine::from_bytes(BytesN::from_array(env, &generator)), amount)
        .to_bytes()
}

fn test_verification_key(env: &Env) -> Groth16VerificationKey {
    let g2 = g2_generator(env);
    Groth16VerificationKey {
        alpha: g1_multiple(env, &scalar(env, 2)),
        beta: g2.clone(),
        gamma: g2.clone(),
        delta: g2,
        ic0: g1_multiple(env, &scalar(env, 3)),
        ic1: g1_multiple(env, &scalar(env, 5)),
        ic2: g1_multiple(env, &scalar(env, 7)),
    }
}

fn test_pairing_vector(env: &Env, inputs: Groth16PublicInputs) -> Groth16Proof {
    use soroban_sdk::crypto::bn254::Bn254Fr;

    // Test-only algebraic vector with public point multipliers. Exercises
    // both digest limbs and all four pairings without a production circuit.
    let high = Bn254Fr::from_u256(inputs.digest_hi);
    let low = Bn254Fr::from_u256(inputs.digest_lo);
    let a = scalar(env, 2 + 3 + 11) + scalar(env, 5) * high + scalar(env, 7) * low;
    Groth16Proof {
        a: g1_multiple(env, &a),
        b: g2_generator(env),
        c: g1_multiple(env, &scalar(env, 11)),
    }
}

fn setup_groth16() -> (Env, Address, ZkCreditVerifierContractClient<'static>, Groth16CreditClaim) {
    use multisig_admin::{AdminAction, MultiSigAdminContract, MultiSigAdminContractClient};

    let (env, admin, verifier) = setup_test();
    let signer1 = Address::generate(&env);
    let signer2 = Address::generate(&env);
    let multisig_id = env.register(
        MultiSigAdminContract,
        (soroban_sdk::vec![&env, signer1.clone(), signer2.clone()], 2u32),
    );
    let multisig = MultiSigAdminContractClient::new(&env, &multisig_id);
    verifier.set_groth16_multisig(&admin, &multisig_id);
    let key = test_verification_key(&env);
    let key_hash = verifier.groth16_key_hash(&key);
    assert!(verifier.try_register_groth16_key(&key).is_err());
    assert!(verifier.try_set_groth16_key_approval(&admin, &key_hash, &true).is_err());

    let proposal = multisig.propose(
        &signer1,
        &AdminAction::SetGroth16KeyApproval(verifier.address.clone(), key_hash.clone(), true),
    );
    assert!(multisig.try_execute(&proposal).is_err());
    multisig.approve(&signer2, &proposal);
    // Clear mock authorization. The multisig's direct invocation is the
    // authorization for the verifier to accept its approval.
    env.set_auths(&[]);
    multisig.execute(&proposal);
    assert_eq!(verifier.register_groth16_key(&key), key_hash);
    env.mock_all_auths();

    let borrower = Address::generate(&env);
    let claim = Groth16CreditClaim {
        key_hash,
        nullifier: BytesN::from_array(&env, &[42; 32]),
        min_score_threshold: 750,
        target_tier: 3,
        expiration: env.ledger().timestamp() + 60,
    };
    (env, borrower, verifier, claim)
}

#[test]
fn groth16_records_tier_and_rejects_replayed_nullifier() {
    let (env, borrower, verifier, claim) = setup_groth16();
    let proof = test_pairing_vector(&env, verifier.groth16_public_inputs(&borrower, &claim));

    let record = verifier.verify_groth16_credit_proof(&borrower, &claim, &proof);
    assert_eq!(record.borrower, borrower);
    assert_eq!(record.tier_granted, claim.target_tier);
    assert_eq!(record.provider_id, String::from_str(&env, "groth16"));
    assert!(verifier.is_nullifier_used(&claim.nullifier));
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &claim, &proof).is_err());
    assert_eq!(verifier.get_total_verifications(), 1);
}

#[test]
fn groth16_rejects_tampered_claim_and_invalid_pairing() {
    let (env, borrower, verifier, claim) = setup_groth16();
    let proof = test_pairing_vector(&env, verifier.groth16_public_inputs(&borrower, &claim));

    let mut changed = claim.clone();
    changed.target_tier += 1;
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &changed, &proof).is_err());
    changed = claim.clone();
    changed.nullifier = BytesN::from_array(&env, &[99; 32]);
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &changed, &proof).is_err());
    changed = claim.clone();
    changed.expiration += 1;
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &changed, &proof).is_err());
    changed = claim.clone();
    changed.min_score_threshold += 1;
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &changed, &proof).is_err());

    let mut bad_proof = proof;
    bad_proof.c = g1_multiple(&env, &scalar(&env, 13));
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &claim, &bad_proof).is_err());
    bad_proof.b = BytesN::from_array(&env, &[0; 128]);
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &claim, &bad_proof).is_err());
    assert!(!verifier.is_nullifier_used(&claim.nullifier));
    assert_eq!(verifier.get_total_verifications(), 0);
}

#[test]
fn groth16_binds_borrower_network_and_verifier_and_checks_expiry() {
    let (env, borrower, verifier, claim) = setup_groth16();
    let original_inputs = verifier.groth16_public_inputs(&borrower, &claim);
    let proof = test_pairing_vector(&env, original_inputs.clone());

    let other_borrower = Address::generate(&env);
    assert!(verifier.try_verify_groth16_credit_proof(&other_borrower, &claim, &proof).is_err());

    let admin = Address::generate(&env);
    let other_id = env.register(ZkCreditVerifierContract, (&admin,));
    let other = ZkCreditVerifierContractClient::new(&env, &other_id);
    let other_inputs = other.groth16_public_inputs(&borrower, &claim);
    assert!(!groth16::verify(&env, test_verification_key(&env), other_inputs, proof.clone()));

    env.ledger().set_network_id([7; 32]);
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &claim, &proof).is_err());
    let proof = test_pairing_vector(&env, verifier.groth16_public_inputs(&borrower, &claim));
    env.ledger().set_timestamp(claim.expiration + 1);
    assert!(verifier.try_verify_groth16_credit_proof(&borrower, &claim, &proof).is_err());
    assert!(!verifier.is_nullifier_used(&claim.nullifier));
}

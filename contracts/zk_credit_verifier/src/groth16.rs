use soroban_sdk::{
    contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine, Bn254G2Affine},
    vec,
    xdr::ToXdr,
    Address, BytesN, Env, U256,
};

#[contracttype]
#[derive(Clone, Debug)]
pub struct Groth16CreditClaim {
    pub key_hash: BytesN<32>,
    pub nullifier: BytesN<32>,
    pub min_score_threshold: u32,
    pub target_tier: u32,
    pub expiration: u64,
}

/// BN254 points in the Soroban host's uncompressed Ethereum encoding.
#[contracttype]
#[derive(Clone, Debug)]
pub struct Groth16Proof {
    pub a: BytesN<64>,
    pub b: BytesN<128>,
    pub c: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Groth16VerificationKey {
    pub alpha: BytesN<64>,
    pub beta: BytesN<128>,
    pub gamma: BytesN<128>,
    pub delta: BytesN<128>,
    pub ic0: BytesN<64>,
    pub ic1: BytesN<64>,
    pub ic2: BytesN<64>,
}

#[contracttype]
#[derive(Clone, Debug)]
pub struct Groth16PublicInputs {
    pub digest_hi: U256,
    pub digest_lo: U256,
}

#[contracttype]
#[derive(Clone)]
struct Groth16Statement {
    version: u32,
    network_id: BytesN<32>,
    verifier: Address,
    borrower: Address,
    claim: Groth16CreditClaim,
}

pub(crate) fn key_hash(env: &Env, key: Groth16VerificationKey) -> BytesN<32> {
    env.crypto().sha256(&key.to_xdr(env)).to_bytes()
}

pub(crate) fn public_inputs(
    env: &Env,
    borrower: Address,
    claim: Groth16CreditClaim,
) -> Groth16PublicInputs {
    let statement = Groth16Statement {
        version: 1,
        network_id: env.ledger().network_id(),
        verifier: env.current_contract_address(),
        borrower,
        claim,
    };
    let digest = env
        .crypto()
        .sha256(&statement.to_xdr(env))
        .to_bytes()
        .to_array();

    // Two big-endian 128-bit limbs preserve the entire digest without
    // reducing it modulo the BN254 scalar field.
    let mut hi = [0; 16];
    let mut lo = [0; 16];
    hi.copy_from_slice(&digest[..16]);
    lo.copy_from_slice(&digest[16..]);
    Groth16PublicInputs {
        digest_hi: U256::from_u128(env, u128::from_be_bytes(hi)),
        digest_lo: U256::from_u128(env, u128::from_be_bytes(lo)),
    }
}

fn checked_g1(env: &Env, bytes: BytesN<64>) -> Bn254G1Affine {
    assert!(
        bytes.to_array() != [0; 64],
        "Unexpected Groth16 G1 identity"
    );
    let point = Bn254G1Affine::from_bytes(bytes);
    assert!(
        env.crypto().bn254().g1_is_on_curve(&point),
        "Invalid Groth16 G1 point"
    );
    point
}

fn non_identity_g2(bytes: BytesN<128>) -> Bn254G2Affine {
    assert!(
        bytes.to_array() != [0; 128],
        "Unexpected Groth16 G2 identity"
    );
    Bn254G2Affine::from_bytes(bytes)
}

pub(crate) fn validate_key(env: &Env, key: &Groth16VerificationKey) {
    checked_g1(env, key.alpha.clone());
    checked_g1(env, key.ic0.clone());
    checked_g1(env, key.ic1.clone());
    checked_g1(env, key.ic2.clone());

    // The host validates on-curve encoding and subgroup membership for all
    // G2 inputs before evaluating the pairings. The G1 identity makes their
    // product equal to one for any well-formed G2 inputs.
    let identity = Bn254G1Affine::from_bytes(BytesN::from_array(env, &[0; 64]));
    assert!(env.crypto().bn254().pairing_check(
        vec![env, identity.clone(), identity.clone(), identity],
        vec![
            env,
            non_identity_g2(key.beta.clone()),
            non_identity_g2(key.gamma.clone()),
            non_identity_g2(key.delta.clone()),
        ],
    ));
}

pub(crate) fn verify(
    env: &Env,
    key: Groth16VerificationKey,
    inputs: Groth16PublicInputs,
    proof: Groth16Proof,
) -> bool {
    let bn254 = env.crypto().bn254();
    let a = checked_g1(env, proof.a);
    let c = checked_g1(env, proof.c);
    let b = non_identity_g2(proof.b);

    let commitment = bn254.g1_msm(
        vec![
            env,
            Bn254G1Affine::from_bytes(key.ic0),
            Bn254G1Affine::from_bytes(key.ic1),
            Bn254G1Affine::from_bytes(key.ic2),
        ],
        vec![
            env,
            Bn254Fr::from_u256(U256::from_u32(env, 1)),
            Bn254Fr::from_u256(inputs.digest_hi),
            Bn254Fr::from_u256(inputs.digest_lo),
        ],
    );

    // e(-A, B) · e(alpha, beta) · e(commitment, gamma) · e(C, delta) = 1.
    bn254.pairing_check(
        vec![env, -a, Bn254G1Affine::from_bytes(key.alpha), commitment, c],
        vec![
            env,
            b,
            Bn254G2Affine::from_bytes(key.beta),
            Bn254G2Affine::from_bytes(key.gamma),
            Bn254G2Affine::from_bytes(key.delta),
        ],
    )
}

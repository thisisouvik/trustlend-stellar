#![no_std]

use soroban_sdk::{
    contract, contractimpl, contracttype, xdr::ToXdr, Address, Bytes, BytesN, Env,
    String, Symbol, Vec,
};

mod events;
mod groth16;

pub use groth16::{
    Groth16CreditClaim, Groth16Proof, Groth16PublicInputs, Groth16VerificationKey,
};

/// Version of the `ZkProofStatement` layout providers sign. Bump it whenever
/// the statement changes so old signatures can never verify against a new
/// layout.
pub const PROOF_STATEMENT_VERSION: u32 = 1;

/// Reputation tier matching borrower_reputation contract enum indexing.
/// 1 = Beginner, 2 = Silver, 3 = Gold, 4 = Platinum
#[contracttype]
#[derive(Clone, Eq, PartialEq, Debug)]
pub enum ZkCreditTier {
    Beginner = 1,
    Silver = 2,
    Gold = 3,
    Platinum = 4,
}

/// Zero-Knowledge proof input parameters provided by the client/prover.
#[contracttype]
#[derive(Clone, Debug)]
pub struct ZkProofPayload {
    /// Unique nullifier hash derived from secret off-chain data + borrower context (SHA-256 / Poseidon)
    pub nullifier: BytesN<32>,
    /// Ed25519 signature by the provider over `proof_digest(borrower, payload)`
    /// (64 bytes). See `ZkProofStatement` for exactly what is signed.
    pub proof_bytes: BytesN<64>,
    /// The provider's Ed25519 public key. Its SHA-256 must equal the
    /// `public_key_hash` registered for `provider_id`.
    pub provider_public_key: BytesN<32>,
    /// Minimum off-chain credit score threshold proven in zero-knowledge (e.g. 700, 750, 800)
    pub min_score_threshold: u32,
    /// Target tier requested based on proven score (1=Beginner, 2=Silver, 3=Gold, 4=Platinum)
    pub target_tier: u32,
    /// Identifier of the trusted ZK provider (e.g., "zkTLS-Bank", "PolygonID-Experian")
    pub provider_id: String,
    /// Expiration ledger timestamp for the generated proof
    pub expiration: u64,
}

/// On-chain record storing the borrower's latest verified ZK credit state.
#[contracttype]
#[derive(Clone, Debug)]
pub struct ZkVerificationRecord {
    pub borrower: Address,
    pub provider_id: String,
    pub min_score_threshold: u32,
    pub tier_granted: u32,
    pub nullifier: BytesN<32>,
    pub verified_at: u64,
}

/// The attestation a registered provider signs with its Ed25519 key.
///
/// It binds every field of the proof to the network, this verifier contract
/// and the borrower, so a signature cannot be replayed on another network or
/// deployment, transferred to another borrower, or reused after changing the
/// tier, score threshold, expiry, provider or nullifier.
///
/// Providers sign the 32-byte SHA-256 digest of this struct's XDR encoding
/// (an `ScVal` map); `proof_digest` returns that digest so it can be obtained
/// by simulation rather than re-implemented off-chain.
#[contracttype]
#[derive(Clone, Debug)]
pub struct ZkProofStatement {
    pub version: u32,
    pub network_id: BytesN<32>,
    pub verifier: Address,
    pub borrower: Address,
    pub provider_id: String,
    pub nullifier: BytesN<32>,
    pub min_score_threshold: u32,
    pub target_tier: u32,
    pub expiration: u64,
}

#[contracttype]
pub enum DataKey {
    Admin,
    /// Trusted provider public key hash mapping: ProviderKey(String) -> BytesN<32>
    ProviderKey(String),
    /// Nullifier tracking key for double-spending prevention: Nullifier(BytesN<32>) -> bool
    Nullifier(BytesN<32>),
    /// Record per borrower: BorrowerRecord(Address) -> ZkVerificationRecord
    BorrowerRecord(Address),
    TotalVerifications,
    Groth16Multisig,
    Groth16KeyApproved(BytesN<32>),
    Groth16Key(BytesN<32>),
}

#[contract]
pub struct ZkCreditVerifierContract;

#[path = "../../support/runtime.rs"]
mod runtime;

#[contractimpl]
impl ZkCreditVerifierContract {
    /// Soroban constructor: runs atomically as part of `stellar contract deploy`
    /// (`-- <constructor args>`), so the contract is never live in an
    /// uninitialised state that a third party could front-run to claim
    /// admin rights (issue #352). There is no public `initialize`.
    pub fn __constructor(env: Env, admin: Address) {
        runtime::extend_instance(&env);
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::TotalVerifications, &0u32);
    }

    /// Admin registers a trusted ZK proof provider (e.g., zkTLS attestation service or Polygon ID issuer).
    ///
    /// `public_key_hash` is the SHA-256 of the provider's 32-byte Ed25519
    /// public key. Re-registering a provider rotates its key: proofs signed
    /// with the previous key stop verifying.
    pub fn register_provider(env: Env, admin: Address, provider_id: String, public_key_hash: BytesN<32>) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);

        let key = DataKey::ProviderKey(provider_id.clone());
        env.storage().instance().set(&key, &public_key_hash);

        events::ProviderRegistered { provider_id, public_key_hash }.publish(&env);
    }

    /// Check if a ZK provider is registered.
    pub fn is_provider_registered(env: Env, provider_id: String) -> bool {
        runtime::extend_instance(&env);
        let key = DataKey::ProviderKey(provider_id);
        env.storage().instance().has(&key)
    }

    /// Check if a nullifier has already been spent.
    pub fn is_nullifier_used(env: Env, nullifier: BytesN<32>) -> bool {
        runtime::extend_instance(&env);
        let key = DataKey::Nullifier(nullifier);
        runtime::persistent(&env).has(&key)
    }

    /// SHA-256 of the `ZkProofStatement` a provider must sign for `borrower`
    /// to submit `proof` to this contract. `proof_bytes` and
    /// `provider_public_key` are not part of the statement and are ignored.
    pub fn proof_digest(env: Env, borrower: Address, proof: ZkProofPayload) -> BytesN<32> {
        runtime::extend_instance(&env);
        Self::statement_digest(&env, &borrower, &proof)
    }

    /// Verify a Zero-Knowledge Credit Proof submitted by a borrower.
    ///
    /// Validates proof expiration, nullifier replay attack protection, provider authorization,
    /// the provider's Ed25519 signature over the proof statement, and records the ZK
    /// verification on-chain.
    pub fn verify_credit_proof(
        env: Env,
        borrower: Address,
        proof: ZkProofPayload,
    ) -> ZkVerificationRecord {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        borrower.require_auth();

        let current_time = env.ledger().timestamp();
        Self::validate_claim(&env, &proof.nullifier, proof.expiration, proof.target_tier, current_time);

        let provider_key = DataKey::ProviderKey(proof.provider_id.clone());
        let pubkey_hash: BytesN<32> = match env.storage().instance().get(&provider_key) {
            Some(hash) => hash,
            None => panic!("Unregistered ZK proof provider"),
        };

        let presented_key_hash: BytesN<32> = env
            .crypto()
            .sha256(&Bytes::from(proof.provider_public_key.clone()))
            .to_bytes();
        if presented_key_hash != pubkey_hash {
            panic!("Provider public key does not match registered key hash");
        }
        // 5b. That key must have signed this exact statement. The host traps
        // on an invalid signature, so nothing below runs for a forged proof.
        let digest = Self::statement_digest(&env, &borrower, &proof);
        env.crypto().ed25519_verify(
            &proof.provider_public_key,
            &Bytes::from(digest),
            &proof.proof_bytes,
        );

        Self::record_verification(&env, ZkVerificationRecord {
            borrower,
            provider_id: proof.provider_id,
            min_score_threshold: proof.min_score_threshold,
            tier_granted: proof.target_tier,
            nullifier: proof.nullifier,
            verified_at: current_time,
        })
    }

    /// Link the TrustLend multisig contract once. Its signer and threshold
    /// changes are managed through its own proposals after linking.
    pub fn set_groth16_multisig(env: Env, admin: Address, multisig: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);
        assert!(
            !env.storage().instance().has(&DataKey::Groth16Multisig),
            "Groth16 multisig already set"
        );
        let threshold: u32 = env.invoke_contract(
            &multisig,
            &Symbol::new(&env, "get_threshold"),
            Vec::new(&env),
        );
        assert!(threshold >= 2, "Groth16 requires at least two signers");
        env.storage().instance().set(&DataKey::Groth16Multisig, &multisig);
    }

    /// Enable a key digest or revoke both the approval and its stored key.
    /// Only the linked multisig contract can authorize this call.
    pub fn set_groth16_key_approval(
        env: Env,
        multisig: Address,
        key_hash: BytesN<32>,
        approved: bool,
    ) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let configured: Address = env.storage().instance().get(&DataKey::Groth16Multisig)
            .expect("Groth16 multisig is not configured");
        assert!(multisig == configured, "Unauthorised Groth16 multisig");
        multisig.require_auth();

        let approval = DataKey::Groth16KeyApproved(key_hash.clone());
        if approved {
            runtime::persistent(&env).set(&approval, &true);
        } else {
            env.storage().persistent().remove(&approval);
            env.storage().persistent().remove(&DataKey::Groth16Key(key_hash.clone()));
        }
        events::Groth16KeyApproval { key_hash, approved }.publish(&env);
    }

    /// Upload the exact key approved by the multisig. The digest commits to
    /// every point, so anyone can perform this step.
    pub fn register_groth16_key(env: Env, key: Groth16VerificationKey) -> BytesN<32> {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let hash = groth16::key_hash(&env, key.clone());
        assert!(
            runtime::persistent(&env).has(&DataKey::Groth16KeyApproved(hash.clone())),
            "Groth16 key has not been approved"
        );
        let storage_key = DataKey::Groth16Key(hash.clone());
        if !runtime::persistent(&env).has(&storage_key) {
            groth16::validate_key(&env, &key);
            runtime::persistent(&env).set(&storage_key, &key);
        }
        hash
    }

    /// SHA-256 of the key's ScVal XDR, used in the multisig proposal.
    pub fn groth16_key_hash(env: Env, key: Groth16VerificationKey) -> BytesN<32> {
        groth16::key_hash(&env, key)
    }

    /// Return the two field elements the prover's circuit must bind, high limb first.
    pub fn groth16_public_inputs(
        env: Env,
        borrower: Address,
        claim: Groth16CreditClaim,
    ) -> Groth16PublicInputs {
        groth16::public_inputs(&env, borrower, claim)
    }

    /// Verify a Groth16 proof for an approved circuit, then record the tier.
    pub fn verify_groth16_credit_proof(
        env: Env,
        borrower: Address,
        claim: Groth16CreditClaim,
        proof: Groth16Proof,
    ) -> ZkVerificationRecord {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        borrower.require_auth();
        let current_time = env.ledger().timestamp();
        Self::validate_claim(&env, &claim.nullifier, claim.expiration, claim.target_tier, current_time);

        let key = runtime::persistent(&env).get(&DataKey::Groth16Key(claim.key_hash.clone()))
            .expect("Groth16 key is not registered");
        let inputs = groth16::public_inputs(&env, borrower.clone(), claim.clone());
        assert!(groth16::verify(&env, key, inputs, proof), "Invalid Groth16 proof");

        Self::record_verification(&env, ZkVerificationRecord {
            borrower,
            provider_id: String::from_str(&env, "groth16"),
            min_score_threshold: claim.min_score_threshold,
            tier_granted: claim.target_tier,
            nullifier: claim.nullifier,
            verified_at: current_time,
        })
    }

    /// Retrieve verified ZK record for a borrower.
    pub fn get_borrower_record(env: Env, borrower: Address) -> ZkVerificationRecord {
        runtime::extend_instance(&env);
        let key = DataKey::BorrowerRecord(borrower);
        runtime::persistent(&env).get(&key)
            .expect("No ZK credit record found for borrower")
    }

    /// Total number of ZK proofs verified by the contract.
    pub fn get_total_verifications(env: Env) -> u32 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::TotalVerifications)
            .unwrap_or(0)
    }

    pub fn get_admin(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .expect("Contract not initialised")
    }

    fn validate_claim(
        env: &Env,
        nullifier: &BytesN<32>,
        expiration: u64,
        target_tier: u32,
        current_time: u64,
    ) {
        assert!(expiration >= current_time, "ZK Proof has expired");
        assert!(
            !runtime::persistent(env).has(&DataKey::Nullifier(nullifier.clone())),
            "Nullifier already spent"
        );
        assert!((1..=4).contains(&target_tier), "Invalid ZK target tier");
    }

    fn record_verification(env: &Env, record: ZkVerificationRecord) -> ZkVerificationRecord {
        let storage = runtime::persistent(env);
        storage.set(&DataKey::Nullifier(record.nullifier.clone()), &true);
        storage.set(&DataKey::BorrowerRecord(record.borrower.clone()), &record);

        let count = Self::get_total_verifications(env.clone());
        env.storage().instance().set(&DataKey::TotalVerifications, &(count + 1));
        events::ProofVerified {
            borrower: record.borrower.clone(),
            provider_id: record.provider_id.clone(),
            min_score_threshold: record.min_score_threshold,
            target_tier: record.tier_granted,
        }
        .publish(env);

        record
    }

    fn statement_digest(env: &Env, borrower: &Address, proof: &ZkProofPayload) -> BytesN<32> {
        let statement = ZkProofStatement {
            version: PROOF_STATEMENT_VERSION,
            network_id: env.ledger().network_id(),
            verifier: env.current_contract_address(),
            borrower: borrower.clone(),
            provider_id: proof.provider_id.clone(),
            nullifier: proof.nullifier.clone(),
            min_score_threshold: proof.min_score_threshold,
            target_tier: proof.target_tier,
            expiration: proof.expiration,
        };
        env.crypto().sha256(&statement.to_xdr(env)).to_bytes()
    }

    fn assert_admin(env: &Env, caller: &Address) {
        let admin: Address = Self::get_admin(env.clone());
        if *caller != admin {
            panic!("Unauthorised: caller is not admin");
        }
    }
}

#[cfg(test)]
mod test;

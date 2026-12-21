use soroban_sdk::{contractevent, Address, BytesN, String};

#[contractevent(topics = ["zk_prov", "register"], data_format = "vec")]
pub struct ProviderRegistered {
    pub provider_id: String,
    pub public_key_hash: BytesN<32>,
}

#[contractevent(topics = ["zk_proof", "verified"], data_format = "vec")]
pub struct ProofVerified {
    pub borrower: Address,
    pub provider_id: String,
    pub min_score_threshold: u32,
    pub target_tier: u32,
}

#[contractevent(topics = ["zk_key", "approval"], data_format = "vec")]
pub struct Groth16KeyApproval {
    pub key_hash: BytesN<32>,
    pub approved: bool,
}

use super::ReputationEvent;
use soroban_sdk::{contractevent, Address, BytesN};

#[contractevent(topics = ["rep", "paused"], data_format = "single-value")]
pub struct Paused {}

#[contractevent(topics = ["rep", "unpaused"], data_format = "single-value")]
pub struct Unpaused {}

#[contractevent(topics = ["oracle", "set"], data_format = "single-value")]
pub struct OracleSet {
    pub oracle: Address,
}

#[contractevent(topics = ["oracle", "score"], data_format = "vec")]
pub struct OracleScore {
    pub borrower: Address,
    pub credit_score: u32,
    pub boost_bps: u32,
}

#[contractevent(topics = ["zk_verif", "set"], data_format = "single-value")]
pub struct VerifierSet {
    pub verifier: Address,
}

#[contractevent(topics = ["zk_tier", "upgrade"], data_format = "vec")]
pub struct ZkTierUpgraded {
    pub borrower: Address,
    pub target_tier: u32,
    pub nullifier: BytesN<32>,
}

#[contractevent(topics = ["rep", "event"], data_format = "vec")]
pub struct ReputationUpdated {
    pub borrower: Address,
    pub event: ReputationEvent,
    pub delta: i32,
    pub new_score: i128,
}

#[contractevent(topics = ["rep", "totals"], data_format = "vec")]
pub struct TotalsUpdated {
    pub borrower: Address,
    pub borrowed_delta: i128,
    pub repaid_delta: i128,
}

#[contractevent(topics = ["rep", "freeze"], data_format = "vec")]
pub struct FreezeChanged {
    pub borrower: Address,
    pub frozen: bool,
}

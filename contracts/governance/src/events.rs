use super::ProposalStatus;
use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["gov", "propose"], data_format = "vec")]
pub struct ProposalCreated {
    pub id: u32,
    pub new_fee_bps: u32,
}

#[contractevent(topics = ["gov", "vote"], data_format = "vec")]
pub struct VoteCast {
    pub proposal_id: u32,
    pub voter: Address,
    pub support: bool,
    pub power: i128,
}

#[contractevent(topics = ["gov", "final"], data_format = "vec")]
pub struct ProposalFinalized {
    pub proposal_id: u32,
    pub status: ProposalStatus,
}

#[contractevent(topics = ["gov", "execute"], data_format = "vec")]
pub struct ProposalExecuted {
    pub proposal_id: u32,
    pub new_value: u32,
}

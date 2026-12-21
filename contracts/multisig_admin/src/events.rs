use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["msig", "propose"], data_format = "single-value")]
pub struct ProposalCreated {
    pub id: u32,
}

#[contractevent(topics = ["msig", "approve"], data_format = "vec")]
pub struct ProposalApproved {
    pub proposal_id: u32,
    pub signer: Address,
}

#[contractevent(topics = ["msig", "exec"], data_format = "single-value")]
pub struct ProposalExecuted {
    pub proposal_id: u32,
}

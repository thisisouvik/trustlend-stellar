use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["escrow", "paused"], data_format = "single-value")]
pub struct Paused {}

#[contractevent(topics = ["escrow", "unpaused"], data_format = "single-value")]
pub struct Unpaused {}

#[contractevent(topics = ["escrow", "token"], data_format = "vec")]
pub struct TokenUpdated {
    pub token: Address,
    pub allowed: bool,
}

#[contractevent(topics = ["escrow", "deposit"], data_format = "vec")]
pub struct Deposit {
    pub lender: Address,
    pub loan_id: u32,
    pub amount: i128,
}

#[contractevent(topics = ["escrow", "withdraw"], data_format = "vec")]
pub struct Withdraw {
    pub lender: Address,
    pub loan_id: u32,
    pub amount: i128,
}

#[contractevent(topics = ["escrow", "transfer"], data_format = "vec")]
pub struct Disbursed {
    pub escrow_id: u32,
    pub loan_id: u32,
    pub borrower: Address,
    pub amount: i128,
}

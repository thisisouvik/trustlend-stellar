use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["pool", "init"], data_format = "vec")]
pub struct PoolInitialized {
    pub admin: Address,
    pub usdc_token: Address,
    pub annual_yield_bps: u32,
}

#[contractevent(topics = ["pool", "deposit"], data_format = "vec")]
pub struct Deposited {
    pub depositor: Address,
    pub amount: i128,
    pub current_ledger: u32,
}

#[contractevent(topics = ["pool", "withdraw"], data_format = "vec")]
pub struct Withdrawn {
    pub depositor: Address,
    pub amount: i128,
    pub yield_amount: i128,
    pub current_ledger: u32,
}

#[contractevent(topics = ["pool", "funded"], data_format = "vec")]
pub struct PoolFunded {
    pub funder: Address,
    pub amount: i128,
}

#[contractevent(topics = ["pool", "paused"], data_format = "single-value")]
pub struct Paused {}

#[contractevent(topics = ["pool", "unpaused"], data_format = "single-value")]
pub struct Unpaused {}

#[contractevent(topics = ["pool", "rate"], data_format = "single-value")]
pub struct YieldRateSet {
    pub new_annual_yield_bps: u32,
}

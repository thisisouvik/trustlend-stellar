use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["treasury", "collect"], data_format = "vec")]
pub struct FeesCollected {
    pub lending_contract: Address,
    pub asset_token: Address,
    pub amount: i128,
}

#[contractevent(topics = ["treasury", "deposit"], data_format = "vec")]
pub struct Deposited {
    pub from: Address,
    pub asset_token: Address,
    pub amount: i128,
}

#[contractevent(topics = ["treasury", "distrib"], data_format = "vec")]
pub struct Distributed {
    pub asset_token: Address,
    pub insurance_amount: i128,
    pub dao_amount: i128,
}

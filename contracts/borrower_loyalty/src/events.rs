use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["loyalty", "config"], data_format = "single-value")]
pub struct ConfigUpdated {}

#[contractevent(topics = ["loyalty", "token"], data_format = "single-value")]
pub struct TokenSet {
    pub reward_token: Address,
}

#[contractevent(topics = ["loyalty", "reward"], data_format = "vec")]
pub struct RewardPaid {
    pub borrower: Address,
    pub amount: i128,
}

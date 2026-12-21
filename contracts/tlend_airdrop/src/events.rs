use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["airdrop", "claim"], data_format = "vec")]
pub struct Claimed {
    pub claimant: Address,
    pub amount: i128,
}

#[contractevent(topics = ["airdrop", "deadline"], data_format = "single-value")]
pub struct DeadlineSet {
    pub deadline: u64,
}

#[contractevent(topics = ["airdrop", "sweep"], data_format = "vec")]
pub struct TokensSwept {
    pub caller: Address,
    pub to: Address,
    pub amount: i128,
}

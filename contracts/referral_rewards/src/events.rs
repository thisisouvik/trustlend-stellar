use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["referral", "paused"], data_format = "single-value")]
pub struct Paused {}

#[contractevent(topics = ["referral", "unpaused"], data_format = "single-value")]
pub struct Unpaused {}

#[contractevent(topics = ["referral", "config"], data_format = "single-value")]
pub struct ConfigUpdated {}

#[contractevent(topics = ["referral", "token"], data_format = "single-value")]
pub struct TokenSet {
    pub reward_token: Address,
}

#[contractevent(topics = ["referral", "lending"], data_format = "single-value")]
pub struct LendingSet {
    pub lending_contract: Address,
}

#[contractevent(topics = ["referral", "withdraw"], data_format = "vec")]
pub struct ReserveWithdrawn {
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["referral", "register"], data_format = "vec")]
pub struct ReferralRegistered {
    pub referee: Address,
    pub referrer: Address,
}

#[contractevent(topics = ["referral", "bonus"], data_format = "vec")]
pub struct BonusPaid {
    pub referrer: Address,
    pub referee: Address,
    pub payout: i128,
}

use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["vesting", "create"], data_format = "vec")]
pub struct ScheduleCreated {
    pub beneficiary: Address,
    pub total_amount: i128,
    pub start_time: u64,
    pub duration_secs: u64,
}

#[contractevent(topics = ["vesting", "claim"], data_format = "vec")]
pub struct Claimed {
    pub beneficiary: Address,
    pub claimable: i128,
}

#[contractevent(topics = ["vesting", "revoke"], data_format = "vec")]
pub struct Revoked {
    pub beneficiary: Address,
    pub unvested: i128,
}

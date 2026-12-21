use soroban_sdk::contractevent;

#[contractevent(topics = ["defmgmt", "paused"], data_format = "single-value")]
pub struct Paused {}

#[contractevent(topics = ["defmgmt", "unpaused"], data_format = "single-value")]
pub struct Unpaused {}

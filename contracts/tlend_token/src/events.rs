use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["approve"], data_format = "vec")]
pub struct Approval {
    #[topic]
    pub from: Address,
    #[topic]
    pub spender: Address,
    pub amount: i128,
    pub expiration_ledger: u32,
}

#[contractevent(topics = ["transfer"], data_format = "single-value")]
pub struct Transfer {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["transfer"])]
pub struct MuxedTransfer {
    #[topic]
    pub from: Address,
    #[topic]
    pub to: Address,
    pub amount: i128,
    pub to_muxed_id: u64,
}

#[contractevent(topics = ["burn"], data_format = "single-value")]
pub struct Burn {
    #[topic]
    pub from: Address,
    pub amount: i128,
}

#[contractevent(topics = ["set_admin"], data_format = "single-value")]
pub struct AdminSet {
    #[topic]
    pub admin: Address,
    pub new_admin: Address,
}

#[contractevent(topics = ["set_auth"], data_format = "single-value")]
pub struct AuthorizationSet {
    #[topic]
    pub id: Address,
    pub authorize: bool,
}

#[contractevent(topics = ["mint"], data_format = "single-value")]
pub struct Mint {
    #[topic]
    pub admin: Address,
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent(topics = ["clawback"], data_format = "single-value")]
pub struct Clawback {
    #[topic]
    pub admin: Address,
    #[topic]
    pub from: Address,
    pub amount: i128,
}

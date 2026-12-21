use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["vault", "deposit"], data_format = "vec")]
pub struct Deposit {
    pub from: Address,
    pub received: i128,
    pub shares: i128,
}

#[contractevent(topics = ["vault", "withdraw"], data_format = "vec")]
pub struct Withdraw {
    pub from: Address,
    pub shares: i128,
    pub amount: i128,
}

#[contractevent(topics = ["vault", "harvest"], data_format = "vec")]
pub struct Harvest {
    pub caller: Address,
    pub yield_amount: i128,
    pub fee: i128,
    pub reinvest: i128,
}

#[contractevent(topics = ["vault", "keeper"], data_format = "vec")]
pub struct KeeperSet {
    pub keeper: Address,
    pub enabled: bool,
}

use soroban_sdk::{contractevent, Address};

#[contractevent(topics = ["auction", "start"], data_format = "vec")]
pub struct AuctionStarted {
    pub loan_id: u32,
    pub start_price: i128,
    pub expires_at: u64,
}

#[contractevent(topics = ["auction", "bid"], data_format = "vec")]
pub struct AuctionSettled {
    pub loan_id: u32,
    pub bidder: Address,
    pub recovered_amount: i128,
    pub surplus_amount: i128,
    pub bad_debt: i128,
}

#[contractevent(topics = ["auction", "expire"], data_format = "vec")]
pub struct AuctionExpired {
    pub loan_id: u32,
    pub collateral_amount: i128,
    pub bad_debt: i128,
}

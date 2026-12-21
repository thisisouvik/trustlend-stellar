use super::{InterestRateModel, LoanStatus};
use soroban_sdk::{contractevent, Address, Symbol};

#[contractevent(topics = ["lending", "paused"], data_format = "single-value")]
pub struct Paused {}

#[contractevent(topics = ["lending", "unpaused"], data_format = "single-value")]
pub struct Unpaused {}

#[contractevent(topics = ["lending", "loyalty"], data_format = "single-value")]
pub struct LoyaltySet {
    pub loyalty: Address,
}

#[contractevent(topics = ["lending", "referral"], data_format = "single-value")]
pub struct ReferralSet {
    pub referral: Address,
}

#[contractevent(topics = ["lending", "rep"], data_format = "single-value")]
pub struct ReputationSet {
    pub reputation: Address,
}

#[contractevent(topics = ["lending", "sweep"], data_format = "vec")]
pub struct TokensSwept {
    pub token: Address,
    pub recipient: Address,
    pub amount: i128,
}

#[contractevent(topics = ["admin", "fee_upd"], data_format = "vec")]
pub struct PlatformFeeUpdated {
    pub fee_type: Symbol,
    pub old_fee_bps: u32,
    pub new_fee_bps: u32,
}

#[contractevent(topics = ["lending", "treasury"], data_format = "single-value")]
pub struct TreasurySet {
    pub treasury: Address,
}

#[contractevent(topics = ["lending", "fee_tkn"], data_format = "single-value")]
pub struct FeeTokenSet {
    pub fee_token: Address,
}

#[contractevent(topics = ["fees", "collected"], data_format = "vec")]
pub struct FeesCollected {
    pub treasury: Address,
    pub fee_token: Address,
    pub uncollected: i128,
}

#[contractevent(topics = ["flash", "loan"], data_format = "vec")]
pub struct FlashLoan {
    pub receiver: Address,
    pub token: Address,
    pub amount: i128,
    pub fee: i128,
}

#[contractevent(topics = ["oracle", "set"], data_format = "single-value")]
pub struct OracleSet {
    pub oracle: Address,
}

#[contractevent(topics = ["colconf", "set"], data_format = "vec")]
pub struct CollateralConfigured {
    pub asset: Address,
    pub clamped_factor: u32,
    pub clamped_volatility: u32,
}

#[contractevent(topics = ["collat", "deposit"], data_format = "vec")]
pub struct CollateralDeposited {
    pub borrower: Address,
    pub asset: Address,
    pub amount: i128,
}

#[contractevent(topics = ["collat", "withdraw"], data_format = "vec")]
pub struct CollateralWithdrawn {
    pub borrower: Address,
    pub asset: Address,
    pub amount: i128,
    pub remaining_amount: i128,
}

#[contractevent(topics = ["loan", "request"], data_format = "vec")]
pub struct LoanRequested {
    pub loan_id: u32,
    pub borrower: Address,
    pub amount: i128,
    pub duration_days: u32,
    pub interest_rate_bps: u32,
    pub total_due: i128,
    pub due_at: u64,
}

#[contractevent(topics = ["loan", "approved"], data_format = "vec")]
pub struct LoanApproved {
    pub loan_id: u32,
    pub lender: Address,
    pub escrow_id: u32,
}

#[contractevent(topics = ["loan", "cancel"], data_format = "vec")]
pub struct LoanCancelled {
    pub loan_id: u32,
    pub borrower: Address,
}

#[contractevent(topics = ["loan", "revoked"], data_format = "single-value")]
pub struct LoanRevoked {
    pub loan_id: u32,
}

#[contractevent(topics = ["loan", "active"], data_format = "single-value")]
pub struct LoanActivated {
    pub loan_id: u32,
}

#[contractevent(topics = ["loan", "payment"], data_format = "vec")]
pub struct LoanPayment {
    pub loan_id: u32,
    pub amount: i128,
    pub remaining_due: i128,
    pub status: LoanStatus,
}

#[contractevent(topics = ["loan", "default"], data_format = "vec")]
pub struct LoanDefaulted {
    pub loan_id: u32,
    pub health_factor: u32,
}

#[contractevent(topics = ["loan", "seized"], data_format = "vec")]
pub struct CollateralSeized {
    pub loan_id: u32,
    pub borrower: Address,
    pub lender: Address,
    pub asset: Address,
    pub seize_amount: i128,
}

#[contractevent(topics = ["loan", "rswitch"], data_format = "vec")]
pub struct RateModelSwitched {
    pub loan_id: u32,
    pub rate_model: InterestRateModel,
    pub fee: i128,
}

#[contractevent(topics = ["loan", "ratechg"], data_format = "vec")]
pub struct FloatingRateUpdated {
    pub loan_id: u32,
    pub new_rate_bps: u32,
    pub remaining_due: i128,
}

#[contractevent(topics = ["grace", "start"], data_format = "vec")]
pub struct GraceStarted {
    pub loan_id: u32,
    pub borrower: Address,
    pub health: u32,
    pub now: u64,
}

#[contractevent(topics = ["grace", "cleared"], data_format = "vec")]
pub struct GraceCleared {
    pub loan_id: u32,
    pub borrower: Address,
    pub health: u32,
}

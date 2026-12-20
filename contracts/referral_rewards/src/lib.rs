#![no_std]
//! Referral rewards for TrustLend (Issue #266).
//!
//! A user who invites a friend earns a bonus once that friend actually takes
//! out a loan. The lending contract calls [`ReferralRewardsContract::claim_referral_bonus`]
//! when a referred borrower's loan activates, and the bonus is transferred
//! on-chain in the same transaction — no manual admin payout step.
//!
//! Design notes:
//!
//! * **Attribution is registered up front.** `register_referral` records
//!   referrer -> referee *before* any loan exists. The pair is immutable once
//!   set, so a referee cannot be re-attributed to a different referrer after
//!   the fact.
//! * **A referee pays out exactly once.** The `BonusPaid(referee)` flag is
//!   checked and set inside the payout path, so a borrower who takes five
//!   loans earns their referrer one bonus, not five.
//! * **Self-referral is rejected** at registration, and re-checked at payout
//!   in case a registration ever slipped through an older contract version.
//! * **Underfunding degrades safely.** Like `borrower_loyalty`, the contract
//!   pays `min(reward, balance)` and returns 0 rather than panicking, so a
//!   drained reward pool can never block a borrower's loan from activating.

use soroban_sdk::{
    contract, contractclient, contractimpl, contracttype, symbol_short, token, Address, BytesN,
    Env, Vec,
};

#[cfg(test)]
mod test;

/// Tunable economics for the referral programme.
#[contracttype]
#[derive(Clone)]
pub struct ReferralConfig {
    /// Flat bonus paid to the referrer, in reward-token stroops.
    pub base_bonus: i128,
    /// Loan principal at which the full `base_bonus` is earned.
    /// Smaller loans scale the bonus down pro-rata.
    pub reference_loan_amount: i128,
    /// Upper bound on the size multiplier, in bps. Caps the payout for a
    /// very large loan so one whale referral cannot drain the pool.
    pub max_size_multiplier_bps: u32,
    /// Minimum loan principal that qualifies for any bonus at all. Raises the
    /// cost of farming the programme with dust loans.
    pub min_qualifying_loan: i128,
    /// Maximum number of referees one referrer can ever be paid for.
    /// Zero means unlimited.
    pub max_referrals_per_referrer: u32,
}

#[contracttype]
pub enum DataKey {
    Admin,
    RewardToken,
    LendingContract,
    Config,
    /// referee -> referrer. Set once at registration, never overwritten.
    ReferrerOf(Address),
    /// referee -> true once a bonus has been paid for them.
    BonusPaid(Address),
    /// referrer -> count of referees they have been paid for.
    PaidReferralCount(Address),
    /// referrer -> lifetime bonus earned.
    ReferrerEarnings(Address),
    TotalBonusesPaid,
    TotalReferralsRegistered,
    MultiSigAdmin,
    MultisigAdmins,
    MultisigThreshold,
    IsPaused,
    /// Whether a signer has authorised pause in a given round (dedup)
    PauseSigner(Address, u32),
    PauseSignerCount,
    /// Whether a signer has authorised unpause in a given round (dedup)
    UnpauseSigner(Address, u32),
    UnpauseSignerCount,
    /// Current pause approval round; advances each time a pause completes
    PauseRound,
    /// Current unpause approval round; advances each time an unpause completes
    UnpauseRound,
}

const ONE_HUNDRED_PERCENT_BPS: u32 = 10_000;

#[contract]
pub struct ReferralRewardsContract;

/// Interface the lending contract invokes on loan activation.
#[contractclient(name = "ReferralRewardsClient")]
pub trait ReferralRewards {
    fn claim_referral_bonus(env: Env, caller: Address, referee: Address, loan_amount: i128)
        -> i128;
}

#[path = "../../support/runtime.rs"]
mod runtime;

#[contractimpl]
impl ReferralRewardsContract {
    /// Soroban constructor: runs atomically as part of `stellar contract deploy`
    /// (`-- <constructor args>`), so the contract is never live in an
    /// uninitialised state that a third party could front-run to claim
    /// admin rights (issue #352). There is no public `initialize`.
    pub fn __constructor(
        env: Env,
        admin: Address,
        reward_token: Address,
        lending_contract: Address,
        config: ReferralConfig,
    ) {
        runtime::extend_instance(&env);
        Self::validate_config(&config);
        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage()
            .instance()
            .set(&DataKey::RewardToken, &reward_token);
        env.storage()
            .instance()
            .set(&DataKey::LendingContract, &lending_contract);
        env.storage().instance().set(&DataKey::Config, &config);
        env.storage()
            .instance()
            .set(&DataKey::TotalBonusesPaid, &0i128);
        env.storage()
            .instance()
            .set(&DataKey::TotalReferralsRegistered, &0u32);
    }

    pub fn upgrade(env: Env, caller: Address, new_wasm_hash: BytesN<32>) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        Self::assert_governance_admin(&env, &caller);
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }

    /// Configure multi-sig admin set for pause/unpause.
    pub fn setup_multisig(env: Env, admin: Address, admins: Vec<Address>, threshold: u32) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);

        if threshold == 0 {
            panic!("Threshold must be at least 1");
        }
        if threshold > admins.len() {
            panic!("Threshold exceeds number of admins");
        }

        let mut final_admins = admins;
        if !final_admins.iter().any(|a| a == admin) {
            final_admins.push_back(admin);
        }

        env.storage()
            .instance()
            .set(&DataKey::MultisigThreshold, &threshold);
        Self::reset_signer_rounds(&env);
        env.storage()
            .instance()
            .set(&DataKey::MultisigAdmins, &final_admins);
        env.storage().instance().set(&DataKey::IsPaused, &false);
        env.storage()
            .instance()
            .set(&DataKey::PauseSignerCount, &0u32);
        env.storage()
            .instance()
            .set(&DataKey::UnpauseSignerCount, &0u32);
    }

    /// One-time bootstrap linking the MultiSigAdmin contract (admin only).
    pub fn set_multisig_admin(env: Env, admin: Address, multisig: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);
        if env.storage().instance().has(&DataKey::MultiSigAdmin) {
            panic!("Multisig admin already configured");
        }
        env.storage()
            .instance()
            .set(&DataKey::MultiSigAdmin, &multisig);
        let mut msig_admins = Vec::new(&env);
        msig_admins.push_back(multisig);
        Self::reset_signer_rounds(&env);
        env.storage()
            .instance()
            .set(&DataKey::MultisigAdmins, &msig_admins);
    }

    pub fn get_multisig_admin(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::MultiSigAdmin)
            .expect("Multisig admin not configured")
    }

    pub fn pause(env: Env, caller: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        Self::assert_multisig_admin(&env, &caller);

        let is_paused: bool = env
            .storage()
            .instance()
            .get(&DataKey::IsPaused)
            .unwrap_or(false);
        if is_paused {
            panic!("Contract is already paused");
        }

        let round = Self::signer_round(&env, &DataKey::PauseRound);
        let signer_key = DataKey::PauseSigner(caller.clone(), round);
        if env.storage().instance().has(&signer_key) {
            panic!("Signer has already authorised pause");
        }
        env.storage().instance().set(&signer_key, &true);

        let count: u32 = env
            .storage()
            .instance()
            .get(&DataKey::PauseSignerCount)
            .unwrap_or(0);
        let new_count = count + 1;
        env.storage()
            .instance()
            .set(&DataKey::PauseSignerCount, &new_count);

        let threshold: u32 = Self::get_multisig_threshold(env.clone());
        if new_count >= threshold {
            env.storage().instance().set(&DataKey::IsPaused, &true);
            Self::close_signer_round(&env, true);
            env.events()
                .publish((symbol_short!("referral"), symbol_short!("paused")), ());
        }
    }

    pub fn unpause(env: Env, caller: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        Self::assert_multisig_admin(&env, &caller);

        let is_paused: bool = env
            .storage()
            .instance()
            .get(&DataKey::IsPaused)
            .unwrap_or(false);
        if !is_paused {
            panic!("Contract is not paused");
        }

        let round = Self::signer_round(&env, &DataKey::UnpauseRound);
        let signer_key = DataKey::UnpauseSigner(caller.clone(), round);
        if env.storage().instance().has(&signer_key) {
            panic!("Signer has already authorised unpause");
        }
        env.storage().instance().set(&signer_key, &true);

        let count: u32 = env
            .storage()
            .instance()
            .get(&DataKey::UnpauseSignerCount)
            .unwrap_or(0);
        let new_count = count + 1;
        env.storage()
            .instance()
            .set(&DataKey::UnpauseSignerCount, &new_count);

        let threshold: u32 = Self::get_multisig_threshold(env.clone());
        if new_count >= threshold {
            env.storage().instance().set(&DataKey::IsPaused, &false);
            Self::close_signer_round(&env, false);
            env.events()
                .publish((symbol_short!("referral"), symbol_short!("unpaused")), ());
        }
    }

    pub fn is_paused(env: Env) -> bool {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::IsPaused)
            .unwrap_or(false)
    }

    pub fn get_multisig_admins(env: Env) -> Vec<Address> {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::MultisigAdmins)
            .unwrap_or(Vec::new(&env))
    }

    pub fn get_multisig_threshold(env: Env) -> u32 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::MultisigThreshold)
            .unwrap_or(1)
    }

    pub fn get_pause_signer_count(env: Env) -> u32 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::PauseSignerCount)
            .unwrap_or(0)
    }

    // ── Views ───────────────────────────────────────────────────────────────

    pub fn get_admin(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .expect("Contract not initialised")
    }

    pub fn get_reward_token(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::RewardToken)
            .expect("Contract not initialised")
    }

    pub fn get_lending_contract(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::LendingContract)
            .expect("Contract not initialised")
    }

    pub fn get_config(env: Env) -> ReferralConfig {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .expect("Contract not initialised")
    }

    /// Who referred `referee`, if anyone.
    pub fn get_referrer_of(env: Env, referee: Address) -> Option<Address> {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::ReferrerOf(referee))
    }

    /// Whether a bonus has already been paid for `referee`.
    pub fn is_bonus_paid(env: Env, referee: Address) -> bool {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::BonusPaid(referee))
            .unwrap_or(false)
    }

    /// Number of referees this referrer has been paid for.
    pub fn get_paid_referral_count(env: Env, referrer: Address) -> u32 {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::PaidReferralCount(referrer))
            .unwrap_or(0)
    }

    /// Lifetime bonus earned by this referrer.
    pub fn get_referrer_earnings(env: Env, referrer: Address) -> i128 {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::ReferrerEarnings(referrer))
            .unwrap_or(0)
    }

    pub fn get_total_bonuses_paid(env: Env) -> i128 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::TotalBonusesPaid)
            .unwrap_or(0)
    }

    pub fn get_total_referrals_registered(env: Env) -> u32 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::TotalReferralsRegistered)
            .unwrap_or(0)
    }

    // ── Admin ───────────────────────────────────────────────────────────────

    pub fn set_config(env: Env, admin: Address, config: ReferralConfig) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);
        Self::assert_not_paused(&env);
        Self::validate_config(&config);
        env.storage().instance().set(&DataKey::Config, &config);
        env.events()
            .publish((symbol_short!("referral"), symbol_short!("config")), ());
    }

    pub fn set_reward_token(env: Env, admin: Address, reward_token: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);
        Self::assert_not_paused(&env);
        env.storage()
            .instance()
            .set(&DataKey::RewardToken, &reward_token);
        env.events().publish(
            (symbol_short!("referral"), symbol_short!("token")),
            reward_token,
        );
    }

    pub fn set_lending_contract(env: Env, admin: Address, lending_contract: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);
        Self::assert_not_paused(&env);
        env.storage()
            .instance()
            .set(&DataKey::LendingContract, &lending_contract);
        env.events().publish(
            (symbol_short!("referral"), symbol_short!("lending")),
            lending_contract,
        );
    }

    /// Withdraw unspent reward tokens (e.g. when winding the programme down).
    /// Multisig-gated — requires multisig admin authorization and contract not paused.
    pub fn withdraw_unspent(env: Env, admin: Address, to: Address, amount: i128) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        let linked: Address = env.storage().instance().get(&DataKey::MultiSigAdmin)
            .expect("Multisig not configured");
        if admin != linked {
            panic!("Unauthorised: caller is not a multisig admin");
        }
        Self::assert_not_paused(&env);
        if amount <= 0 {
            panic!("Withdrawal amount must be positive");
        }
        let token_addr: Address = env
            .storage()
            .instance()
            .get(&DataKey::RewardToken)
            .expect("Contract not initialised");
        let contract_addr = env.current_contract_address();
        let token_client = token::Client::new(&env, &token_addr);
        if token_client.balance(&contract_addr) < amount {
            panic!("Insufficient reward balance");
        }
        token_client.transfer(&contract_addr, &to, &amount);
        env.events().publish(
            (symbol_short!("referral"), symbol_short!("withdraw")),
            (to, amount),
        );
    }

    // ── Registration ────────────────────────────────────────────────────────

    /// Record that `referrer` invited `referee`.
    ///
    /// Authorised by the referee: the invited user is the one who acts on the
    /// link, and requiring their auth stops anyone from claiming strangers as
    /// their referees. The pair is immutable once written.
    pub fn register_referral(env: Env, referee: Address, referrer: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        referee.require_auth();
        Self::assert_not_paused(&env);

        if referee == referrer {
            panic!("Cannot refer yourself");
        }
        if runtime::persistent(&env).has(&DataKey::ReferrerOf(referee.clone()))
        {
            panic!("Referee already has a referrer");
        }
        // A referee who has already borrowed is not a new user; attributing
        // them now would pay for a customer the referrer did not bring in.
        if Self::is_bonus_paid(env.clone(), referee.clone()) {
            panic!("Referee has already generated a bonus");
        }

        runtime::persistent(&env).set(&DataKey::ReferrerOf(referee.clone()), &referrer);

        let total: u32 = env
            .storage()
            .instance()
            .get(&DataKey::TotalReferralsRegistered)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalReferralsRegistered, &(total + 1));

        env.events().publish(
            (symbol_short!("referral"), symbol_short!("register")),
            (referee, referrer),
        );
    }

    // ── Payout ──────────────────────────────────────────────────────────────

    /// Pay the referrer of `referee`, if one is registered and unpaid.
    ///
    /// Invoked by the lending contract when a referred borrower's loan
    /// activates. Returns the amount actually transferred, or 0 when no bonus
    /// is due for any reason. **This function never panics on a business-rule
    /// miss** — a referral problem must not prevent a loan from activating.
    pub fn claim_referral_bonus(
        env: Env,
        caller: Address,
        referee: Address,
        loan_amount: i128,
    ) -> i128 {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();

        if Self::is_paused(env.clone()) {
            return 0;
        }

        let lending: Address = env
            .storage()
            .instance()
            .get(&DataKey::LendingContract)
            .expect("Contract not initialised");
        if caller != lending {
            return 0;
        }

        // Already paid for this referee — a second loan earns nothing more.
        if Self::is_bonus_paid(env.clone(), referee.clone()) {
            return 0;
        }

        let referrer: Address = match runtime::persistent(&env)
            .get(&DataKey::ReferrerOf(referee.clone()))
        {
            Some(addr) => addr,
            None => return 0,
        };

        // Defence in depth: reject a self-referral even if one was somehow
        // registered by an earlier contract version.
        if referrer == referee {
            return 0;
        }

        let config: ReferralConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .expect("Contract not initialised");

        if loan_amount < config.min_qualifying_loan {
            return 0;
        }

        // Enforce the per-referrer cap.
        let paid_count: u32 = Self::get_paid_referral_count(env.clone(), referrer.clone());
        if config.max_referrals_per_referrer > 0 && paid_count >= config.max_referrals_per_referrer
        {
            return 0;
        }

        let bonus = Self::calculate_bonus(&config, loan_amount);
        if bonus <= 0 {
            return 0;
        }

        let token_addr: Address = env
            .storage()
            .instance()
            .get(&DataKey::RewardToken)
            .expect("Contract not initialised");
        let contract_addr = env.current_contract_address();
        let token_client = token::Client::new(&env, &token_addr);
        let balance = token_client.balance(&contract_addr);

        // Pay what we can. An empty pool yields 0 rather than a panic.
        let payout = if balance >= bonus { bonus } else { balance };
        if payout <= 0 {
            return 0;
        }

        // Mark paid *before* transferring, so a re-entrant token hook cannot
        // observe an unpaid flag and claim the bonus twice.
        runtime::persistent(&env).set(&DataKey::BonusPaid(referee.clone()), &true);
        runtime::persistent(&env).set(
            &DataKey::PaidReferralCount(referrer.clone()),
            &(paid_count + 1),
        );

        let prev_earnings: i128 = Self::get_referrer_earnings(env.clone(), referrer.clone());
        runtime::persistent(&env).set(
            &DataKey::ReferrerEarnings(referrer.clone()),
            &(prev_earnings + payout),
        );

        let total: i128 = env
            .storage()
            .instance()
            .get(&DataKey::TotalBonusesPaid)
            .unwrap_or(0);
        env.storage()
            .instance()
            .set(&DataKey::TotalBonusesPaid, &(total + payout));

        env.events().publish(
            (symbol_short!("referral"), symbol_short!("bonus")),
            (referrer.clone(), referee, payout),
        );

        token_client.transfer(&contract_addr, &referrer, &payout);

        payout
    }

    /// Preview the bonus a given loan size would earn, without paying it.
    pub fn calculate_bonus_view(env: Env, loan_amount: i128) -> i128 {
        runtime::extend_instance(&env);
        let config: ReferralConfig = env
            .storage()
            .instance()
            .get(&DataKey::Config)
            .expect("Contract not initialised");
        if loan_amount < config.min_qualifying_loan {
            return 0;
        }
        Self::calculate_bonus(&config, loan_amount)
    }

    // ── Internals ───────────────────────────────────────────────────────────

    /// Bonus scales linearly with loan size up to `max_size_multiplier_bps`.
    fn calculate_bonus(config: &ReferralConfig, loan_amount: i128) -> i128 {
        if loan_amount <= 0 || config.base_bonus <= 0 {
            return 0;
        }

        let ratio_bps = loan_amount
            .checked_mul(ONE_HUNDRED_PERCENT_BPS as i128)
            .expect("Overflow computing size ratio")
            .checked_div(config.reference_loan_amount)
            .expect("Division by zero");

        let capped_bps = if ratio_bps > config.max_size_multiplier_bps as i128 {
            config.max_size_multiplier_bps as i128
        } else {
            ratio_bps
        };

        config
            .base_bonus
            .checked_mul(capped_bps)
            .expect("Overflow computing bonus")
            .checked_div(ONE_HUNDRED_PERCENT_BPS as i128)
            .expect("Division by zero")
    }

    fn validate_config(config: &ReferralConfig) {
        if config.base_bonus < 0 {
            panic!("base_bonus must be non-negative");
        }
        if config.reference_loan_amount <= 0 {
            panic!("reference_loan_amount must be positive");
        }
        if config.min_qualifying_loan < 0 {
            panic!("min_qualifying_loan must be non-negative");
        }
        if config.max_size_multiplier_bps > ONE_HUNDRED_PERCENT_BPS * 10 {
            panic!("max_size_multiplier_bps too high");
        }
    }

    fn assert_governance_admin(env: &Env, caller: &Address) {
        if let Some(linked) = env.storage().instance().get::<_, Address>(&DataKey::MultiSigAdmin) {
            if *caller != linked {
                panic!("Unauthorised: caller is not a multisig admin");
            }
        } else {
            Self::assert_admin(env, caller);
        }
    }

    fn assert_admin(env: &Env, caller: &Address) {
        let admin: Address = env
            .storage()
            .instance()
            .get(&DataKey::Admin)
            .expect("Contract not initialised");
        if *caller != admin {
            panic!("Unauthorised: caller is not admin");
        }
    }

    fn assert_multisig_admin(env: &Env, caller: &Address) {
        let multisig_admins: Vec<Address> = env
            .storage()
            .instance()
            .get(&DataKey::MultisigAdmins)
            .unwrap_or(Vec::new(env));
        if multisig_admins.is_empty() {
            panic!("Multisig not configured");
        }
        if !multisig_admins.iter().any(|a| a == *caller) {
            panic!("Unauthorised: caller is not a multisig admin");
        }
    }

    fn assert_not_paused(env: &Env) {
        let is_paused: bool = env
            .storage()
            .instance()
            .get(&DataKey::IsPaused)
            .unwrap_or(false);
        if is_paused {
            panic!("Contract is paused");
        }
    }

    // ── Pause / unpause signer rounds (issue #354) ───────────────────────────

    /// Current approval round for pause (`PauseRound`) or unpause
    /// (`UnpauseRound`). Signer approvals are keyed by round, so approvals
    /// from a completed cycle can never block the same signers in a later one.
    fn signer_round(env: &Env, round_key: &DataKey) -> u32 {
        env.storage().instance().get(round_key).unwrap_or(0)
    }

    /// Close the current pause (`pause == true`) or unpause round: delete its
    /// per-signer approvals for the current signer set, reset the counter and
    /// advance to a fresh round. Deleting the entries keeps instance storage
    /// from growing with every cycle; advancing the round guarantees a clean
    /// slate even for approvals of signers no longer in the set.
    fn close_signer_round(env: &Env, pause: bool) {
        let (round_key, count_key) = if pause {
            (DataKey::PauseRound, DataKey::PauseSignerCount)
        } else {
            (DataKey::UnpauseRound, DataKey::UnpauseSignerCount)
        };
        let round = Self::signer_round(env, &round_key);
        let admins: Vec<Address> = env
            .storage()
            .instance()
            .get(&DataKey::MultisigAdmins)
            .unwrap_or(Vec::new(env));
        for admin in admins.iter() {
            let signer_key = if pause {
                DataKey::PauseSigner(admin, round)
            } else {
                DataKey::UnpauseSigner(admin, round)
            };
            env.storage().instance().remove(&signer_key);
        }
        env.storage().instance().set(&count_key, &0u32);
        env.storage().instance().set(&round_key, &(round + 1));
    }

    /// Start fresh pause and unpause rounds. Called whenever the signer set
    /// changes, so partial approvals from the old set neither linger as
    /// "already authorised" nor count toward the new set's threshold.
    fn reset_signer_rounds(env: &Env) {
        Self::close_signer_round(env, true);
        Self::close_signer_round(env, false);
    }
}

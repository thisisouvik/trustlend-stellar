#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, Address, BytesN, Env, String, Vec,
};

// ─── Types ────────────────────────────────────────────────────────────────────

/// Reputation tiers — determine loan limits and interest rates.
#[contracttype]
#[derive(Clone, Eq, PartialEq)]
#[cfg_attr(test, derive(Debug))]
pub enum ReputationTier {
    None,
    Beginner,
    Silver,
    Gold,
    Platinum,
}

/// Reputation events — each one carries a fixed point delta.
#[contracttype]
#[derive(Clone, Eq, PartialEq)]
#[cfg_attr(test, derive(Debug))]
pub enum ReputationEvent {
    TestLoanRepaid,   // +50 pts
    LoanRepaidOnTime, // +20 pts
    LoanPaidEarly,    // +30 pts
    LoanLate1Day,     // -5  pts
    LoanLate7Days,    // -50 pts
    LoanDefaulted,    // -100 pts
    LateWarning,      // -50 pts (applied on Day 8 of overdue)
}

/// Bitmask flags for BorrowerProfile to pack multiple boolean flags into a single u32.
pub const FLAG_IS_FROZEN: u32 = 1 << 0; // Bit 0: Account is frozen
pub const FLAG_IS_ACTIVE: u32 = 1 << 1; // Bit 1: Account is active
pub const FLAG_IS_VERIFIED: u32 = 1 << 2; // Bit 2: KYC / identity verified
pub const FLAG_ZK_UPGRADED: u32 = 1 << 3; // Bit 3: Upgraded via ZK credit proof

/// Historical score checkpoint at a specific ledger sequence.
#[contracttype]
#[derive(Clone, Eq, PartialEq)]
#[cfg_attr(test, derive(Debug))]
pub struct ReputationCheckpoint {
    pub ledger: u32,
    pub score: i128,
}

/// Full on-chain borrower profile stored in persistent ledger storage.
#[contracttype]
#[derive(Clone)]
pub struct BorrowerProfile {
    pub address: Address,
    /// Raw score: 0..=1000+
    pub reputation_score: i128,
    pub reputation_tier: ReputationTier,
    /// Total XLM ever borrowed (stroops)
    pub total_borrowed: i128,
    /// Total XLM ever repaid (stroops)
    pub total_repaid: i128,
    pub default_count: u32,
    /// Successful loans repaid
    pub loan_count: u32,
    /// Ledger timestamp of profile creation
    pub created_at: u64,
    /// Packed bitmask flags (is_frozen, is_active, is_verified, zk_upgraded, etc.)
    pub flags: u32,
    pub freeze_reason: String,
}

impl BorrowerProfile {
    #[inline]
    pub fn is_frozen(&self) -> bool {
        (self.flags & FLAG_IS_FROZEN) != 0
    }

    #[inline]
    pub fn set_frozen(&mut self, frozen: bool) {
        if frozen {
            self.flags |= FLAG_IS_FROZEN;
            self.flags &= !FLAG_IS_ACTIVE;
        } else {
            self.flags &= !FLAG_IS_FROZEN;
            self.flags |= FLAG_IS_ACTIVE;
        }
    }

    #[inline]
    pub fn is_active(&self) -> bool {
        (self.flags & FLAG_IS_ACTIVE) != 0
    }

    #[inline]
    pub fn set_active(&mut self, active: bool) {
        if active {
            self.flags |= FLAG_IS_ACTIVE;
        } else {
            self.flags &= !FLAG_IS_ACTIVE;
        }
    }

    #[inline]
    pub fn is_verified(&self) -> bool {
        (self.flags & FLAG_IS_VERIFIED) != 0
    }

    #[inline]
    pub fn set_verified(&mut self, verified: bool) {
        if verified {
            self.flags |= FLAG_IS_VERIFIED;
        } else {
            self.flags &= !FLAG_IS_VERIFIED;
        }
    }

    #[inline]
    pub fn is_zk_upgraded(&self) -> bool {
        (self.flags & FLAG_ZK_UPGRADED) != 0
    }

    #[inline]
    pub fn set_zk_upgraded(&mut self, upgraded: bool) {
        if upgraded {
            self.flags |= FLAG_ZK_UPGRADED;
        } else {
            self.flags &= !FLAG_ZK_UPGRADED;
        }
    }
}

/// Verified off-chain credit data ingested from a Decentralized Credit Oracle.
///
/// An authorized off-chain oracle (a Node service — see `scripts/oracle-post-credit-score.mjs`)
/// aggregates Web2 signals (utility-bill history, mobile-money / telecom payments,
/// banking history, etc.), normalises them to a single `credit_score` and posts it
/// on-chain. The contract uses it to *increase* a borrower's maximum loan limit.
#[contracttype]
#[derive(Clone)]
pub struct OracleCreditData {
    /// Normalised off-chain credit score, 0..=`MAX_ORACLE_SCORE`.
    pub credit_score: u32,
    /// Number of distinct verified Web2 data sources backing this score
    /// (e.g. 3 = utility + telecom + banking).
    pub data_sources: u32,
    /// Resulting max-loan boost in basis-points (10_000 = +100 %), derived
    /// deterministically from `credit_score` and capped at `MAX_LIMIT_BOOST_BPS`.
    pub loan_limit_boost_bps: u32,
    /// Free-form provider tag, e.g. "plaid", "mobile-money", "experian".
    pub provider: String,
    /// Ledger timestamp when the oracle posted this record.
    pub updated_at: u64,
}

/// Ledger storage keys.
#[contracttype]
pub enum DataKey {
    BorrowerProfile(Address),
    /// Stores the contract admin Address
    Admin,
    /// Stores the authorized Credit Oracle Address (set by admin)
    Oracle,
    /// Stores the latest OracleCreditData for a borrower
    OracleData(Address),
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
    ZkVerifier,
    /// Historical score checkpoints for an account (deduped by ledger sequence)
    Checkpoints(Address),
}

// ─── Oracle constants ───────────────────────────────────────────────────────────

/// Maximum normalised credit score the oracle may post.
const MAX_ORACLE_SCORE: u32 = 1000;
/// Hard cap on the max-loan boost an oracle score can grant (10_000 bps = +100 %).
const MAX_LIMIT_BOOST_BPS: u32 = 10_000;
/// How long an oracle record is considered fresh (90 days, in seconds).
/// Stale records are ignored when computing the max loan.
const ORACLE_VALIDITY_SECONDS: u64 = 90 * 24 * 60 * 60;

// ─── Contract ─────────────────────────────────────────────────────────────────

#[contract]
pub struct BorrowerReputationContract;

#[path = "../../support/runtime.rs"]
mod runtime;

#[contractimpl]
impl BorrowerReputationContract {
    // ── Admin ─────────────────────────────────────────────────────────────────

    /// Soroban constructor: runs atomically as part of `stellar contract deploy`
    /// (`-- <constructor args>`), so the contract is never live in an
    /// uninitialised state that a third party could front-run to claim
    /// admin rights (issue #352). There is no public `initialize`.
    pub fn __constructor(env: Env, admin: Address) {
        runtime::extend_instance(&env);
        env.storage().instance().set(&DataKey::Admin, &admin);
    }

    /// Upgrade the contract's code while preserving its storage.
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
            // Clear this round's approvals so the same signers can act again
            // in the next cycle (issue #354).
            Self::close_signer_round(&env, true);
            env.events()
                .publish((symbol_short!("rep"), symbol_short!("paused")), ());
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
            // Clear this round's approvals so the same signers can act again
            // in the next cycle (issue #354).
            Self::close_signer_round(&env, false);
            env.events()
                .publish((symbol_short!("rep"), symbol_short!("unpaused")), ());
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

    pub fn get_admin(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .expect("Contract not initialised")
    }

    // ── Borrower profile ──────────────────────────────────────────────────────

    /// Called by borrower after KYC is approved (borrower signs the tx).
    pub fn init_borrower(env: Env, borrower: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        borrower.require_auth();
        let key = DataKey::BorrowerProfile(borrower.clone());
        if runtime::persistent(&env).has(&key) {
            panic!("Profile already exists");
        }
        let profile = BorrowerProfile {
            address: borrower.clone(),
            reputation_score: 0,
            reputation_tier: ReputationTier::None,
            total_borrowed: 0,
            total_repaid: 0,
            default_count: 0,
            loan_count: 0,
            created_at: env.ledger().timestamp(),
            flags: FLAG_IS_ACTIVE,
            freeze_reason: String::from_str(&env, ""),
        };
        runtime::persistent(&env).set(&key, &profile);
        Self::write_checkpoint(&env, &borrower, 0);
    }

    pub fn has_profile(env: Env, borrower: Address) -> bool {
        runtime::extend_instance(&env);
        runtime::persistent(&env).has(&DataKey::BorrowerProfile(borrower))
    }

    pub fn get_profile(env: Env, borrower: Address) -> BorrowerProfile {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::BorrowerProfile(borrower))
            .expect("Profile not found")
    }

    /// Raw reputation score, or 0 if the borrower has no profile.
    /// Used by the Governance contract as reputation-weighted voting power.
    pub fn get_reputation_score(env: Env, borrower: Address) -> i128 {
        runtime::extend_instance(&env);
        runtime::persistent(&env)
            .get::<DataKey, BorrowerProfile>(&DataKey::BorrowerProfile(borrower))
            .map(|p| p.reputation_score)
            .unwrap_or(0)
    }

    /// Read reputation score snapshotted at a specific past ledger sequence.
    /// Used by GovernanceContract for proposal checkpointing.
    pub fn get_past_reputation_score(env: Env, borrower: Address, ledger: u32) -> i128 {
        runtime::extend_instance(&env);
        if ledger > env.ledger().sequence() {
            panic!("Cannot query future ledger");
        }
        let key = DataKey::Checkpoints(borrower.clone());
        let checkpoints: Vec<ReputationCheckpoint> = match runtime::persistent(&env).get(&key) {
            Some(cps) => cps,
            None => {
                return Self::get_reputation_score(env, borrower);
            }
        };

        let len = checkpoints.len();
        if len == 0 {
            return Self::get_reputation_score(env, borrower);
        }

        let first = checkpoints.get(0).unwrap();
        if ledger < first.ledger {
            return 0;
        }

        let last = checkpoints.get(len - 1).unwrap();
        if ledger >= last.ledger {
            return last.score;
        }

        let mut low: u32 = 0;
        let mut high: u32 = len - 1;
        let mut result = 0i128;

        while low <= high {
            let mid = low + (high - low) / 2;
            let cp = checkpoints.get(mid).unwrap();
            if cp.ledger <= ledger {
                result = cp.score;
                low = mid + 1;
            } else {
                if mid == 0 {
                    break;
                }
                high = mid - 1;
            }
        }

        result
    }

    /// Alias for `get_past_reputation_score`.
    pub fn get_reputation_score_at_ledger(env: Env, borrower: Address, ledger: u32) -> i128 {
        runtime::extend_instance(&env);
        Self::get_past_reputation_score(env, borrower, ledger)
    }

    /// Return all checkpoints recorded for an account.
    pub fn get_checkpoints(env: Env, borrower: Address) -> Vec<ReputationCheckpoint> {
        runtime::extend_instance(&env);
        let key = DataKey::Checkpoints(borrower);
        runtime::persistent(&env).get(&key)
            .unwrap_or_else(|| Vec::new(&env))
    }

    // ── Loan eligibility ──────────────────────────────────────────────────────

    /// Max loan in stroops (1 XLM = 10_000_000 stroops).
    ///
    /// Base limit comes from the borrower's reputation tier. If the borrower has
    /// *fresh* oracle credit data, the limit is boosted by
    /// `base * loan_limit_boost_bps / 10_000`. Stale records are ignored.
    pub fn calculate_max_loan(env: Env, borrower: Address) -> i128 {
        runtime::extend_instance(&env);
        let profile = Self::get_profile(env.clone(), borrower.clone());
        let base = Self::tier_max_loan(&profile.reputation_tier);
        if profile.is_frozen() {
            return base; // frozen accounts get no oracle boost
        }
        Self::apply_oracle_boost(&env, &borrower, base)
    }

    /// Interest rate in basis-points (1500 = 15.00 % APY).
    pub fn calculate_interest_rate(env: Env, borrower: Address) -> u32 {
        runtime::extend_instance(&env);
        let profile = Self::get_profile(env, borrower);
        Self::tier_interest_rate(&profile.reputation_tier)
    }

    /// Reputation tier as a numeric index
    /// (0=None, 1=Beginner, 2=Silver, 3=Gold, 4=Platinum).
    ///
    /// Used by the LendingContract to snapshot a borrower's verified tier at
    /// loan creation, so it never has to trust a client-supplied value.
    pub fn get_reputation_tier(env: Env, borrower: Address) -> u32 {
        runtime::extend_instance(&env);
        let profile = Self::get_profile(env, borrower);
        Self::tier_index(&profile.reputation_tier)
    }

    /// One-time bootstrap linking the MultiSigAdmin contract (admin only).
    /// Once set, `set_oracle` can ONLY be called by this address — a
    /// compromised single admin key can no longer redirect who is trusted to
    /// write credit-score data.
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

    // ── Decentralized Credit Oracle ────────────────────────────────────────────

    /// Register / rotate the authorized Credit Oracle address. Multisig-gated
    /// — see `set_multisig_admin`. Only this oracle address may call
    /// `submit_credit_score`.
    pub fn set_oracle(env: Env, caller: Address, oracle: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        Self::assert_governance_admin(&env, &caller);
        env.storage().instance().set(&DataKey::Oracle, &oracle);
        env.events()
            .publish((symbol_short!("oracle"), symbol_short!("set")), oracle);
    }

    /// Read the currently authorized oracle address.
    pub fn get_oracle(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Oracle)
            .expect("Oracle not configured")
    }

    /// Ingest verified off-chain credit data for a borrower.
    ///
    /// Must be signed by the authorized oracle (see `set_oracle`). The off-chain
    /// service is responsible for verifying the Web2 sources and normalising them
    /// to `credit_score` (0..=`MAX_ORACLE_SCORE`). The resulting boost is derived
    /// deterministically on-chain so the mapping is auditable.
    pub fn submit_credit_score(
        env: Env,
        oracle: Address,
        borrower: Address,
        credit_score: u32,
        data_sources: u32,
        provider: String,
    ) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        oracle.require_auth();
        Self::assert_oracle(&env, &oracle);

        if credit_score > MAX_ORACLE_SCORE {
            panic!("credit_score exceeds MAX_ORACLE_SCORE");
        }

        // Borrower must have an on-chain profile, and must not be frozen.
        let profile = Self::get_profile(env.clone(), borrower.clone());
        if profile.is_frozen() {
            panic!("Cannot post oracle data for a frozen account");
        }

        let boost_bps = Self::score_to_boost_bps(credit_score);
        let data = OracleCreditData {
            credit_score,
            data_sources,
            loan_limit_boost_bps: boost_bps,
            provider,
            updated_at: env.ledger().timestamp(),
        };
        runtime::persistent(&env).set(&DataKey::OracleData(borrower.clone()), &data);

        env.events().publish(
            (symbol_short!("oracle"), symbol_short!("score")),
            (borrower, credit_score, boost_bps),
        );
    }

    pub fn has_oracle_data(env: Env, borrower: Address) -> bool {
        runtime::extend_instance(&env);
        runtime::persistent(&env).has(&DataKey::OracleData(borrower))
    }

    pub fn get_oracle_data(env: Env, borrower: Address) -> OracleCreditData {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::OracleData(borrower))
            .expect("No oracle data for borrower")
    }

    // ── ZK Credit Tier Upgrade ──────────────────────────────────────────────────

    pub fn set_zk_verifier(env: Env, admin: Address, verifier: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);
        env.storage()
            .instance()
            .set(&DataKey::ZkVerifier, &verifier);
        env.events()
            .publish((symbol_short!("zk_verif"), symbol_short!("set")), verifier);
    }

    pub fn get_zk_verifier(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::ZkVerifier)
            .expect("ZK verifier not configured")
    }

    pub fn apply_zk_tier_upgrade(
        env: Env,
        caller: Address,
        borrower: Address,
        target_tier: u32,
        nullifier: BytesN<32>,
    ) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        let is_admin = env
            .storage()
            .instance()
            .get::<DataKey, Address>(&DataKey::Admin)
            .map(|a| a == caller)
            .unwrap_or(false);
        let is_zk_verifier = env
            .storage()
            .instance()
            .get::<DataKey, Address>(&DataKey::ZkVerifier)
            .map(|v| v == caller)
            .unwrap_or(false);
        if !is_admin && !is_zk_verifier {
            panic!("Unauthorised: caller is neither admin nor registered ZK verifier");
        }

        Self::assert_not_paused(&env);

        let key = DataKey::BorrowerProfile(borrower.clone());
        let mut profile: BorrowerProfile = runtime::persistent(&env).get(&key)
            .expect("Profile not found");

        if profile.is_frozen() {
            panic!("Cannot upgrade frozen account");
        }

        let new_tier = match target_tier {
            1 => ReputationTier::Beginner,
            2 => ReputationTier::Silver,
            3 => ReputationTier::Gold,
            4 => ReputationTier::Platinum,
            _ => panic!("Invalid target tier"),
        };

        let min_score = match target_tier {
            1 => 50,
            2 => 150,
            3 => 500,
            4 => 1000,
            _ => 0,
        };

        if profile.reputation_score < min_score {
            profile.reputation_score = min_score;
        }
        profile.reputation_tier = new_tier;
        profile.set_zk_upgraded(true);

        runtime::persistent(&env).set(&key, &profile);
        Self::write_checkpoint(&env, &borrower, profile.reputation_score);

        env.events().publish(
            (symbol_short!("zk_tier"), symbol_short!("upgrade")),
            (borrower, target_tier, nullifier),
        );
    }

    // ── Mutations (admin-only for MVP) ────────────────────────────────────────

    /// Apply a reputation event.
    /// `caller` must be the admin (or an authorised lending contract in future).
    pub fn add_reputation_event(
        env: Env,
        caller: Address,
        borrower: Address,
        event: ReputationEvent,
    ) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        Self::assert_admin(&env, &caller);
        Self::assert_not_paused(&env);

        let key = DataKey::BorrowerProfile(borrower.clone());
        let mut profile: BorrowerProfile = runtime::persistent(&env).get(&key)
            .expect("Profile not found");

        if profile.is_frozen() {
            panic!("Cannot modify frozen account");
        }

        let (delta, flag_default, flag_repaid) = Self::event_info(&event);
        // All arithmetic in i128 (the stored width): downcasting the score to
        // i32 would wrap scores above i32::MAX. `delta as i128` only widens.
        let new_score = profile
            .reputation_score
            .saturating_add(delta as i128)
            .max(0);
        profile.reputation_score = new_score;
        profile.reputation_tier = Self::score_to_tier(new_score);

        if flag_default {
            profile.default_count += 1;
        }
        if flag_repaid {
            profile.loan_count += 1;
        }

        runtime::persistent(&env).set(&key, &profile);
        Self::write_checkpoint(&env, &borrower, new_score);

        env.events().publish(
            (symbol_short!("rep"), symbol_short!("event")),
            (borrower, event, delta, new_score),
        );
    }

    /// Update cumulative borrowed/repaid amounts.
    pub fn update_loan_totals(
        env: Env,
        caller: Address,
        borrower: Address,
        borrowed_delta: i128,
        repaid_delta: i128,
    ) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        Self::assert_admin(&env, &caller);

        let key = DataKey::BorrowerProfile(borrower.clone());
        let mut profile: BorrowerProfile = runtime::persistent(&env).get(&key)
            .expect("Profile not found");

        profile.total_borrowed += borrowed_delta;
        profile.total_repaid += repaid_delta;
        runtime::persistent(&env).set(&key, &profile);

        env.events().publish(
            (symbol_short!("rep"), symbol_short!("totals")),
            (borrower, borrowed_delta, repaid_delta),
        );
    }

    /// Freeze an account (admin only).
    pub fn freeze_account(env: Env, admin: Address, borrower: Address, reason: String) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);
        Self::assert_not_paused(&env);

        let key = DataKey::BorrowerProfile(borrower.clone());
        let mut profile: BorrowerProfile = runtime::persistent(&env).get(&key)
            .expect("Profile not found");

        profile.set_frozen(true);
        profile.freeze_reason = reason;
        profile.reputation_score = 0;
        profile.reputation_tier = ReputationTier::None;
        runtime::persistent(&env).set(&key, &profile);
        Self::write_checkpoint(&env, &borrower, 0);

        env.events().publish(
            (symbol_short!("rep"), symbol_short!("freeze")),
            (borrower, true),
        );
    }

    /// Unfreeze an account (admin only).
    pub fn unfreeze_account(env: Env, admin: Address, borrower: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);

        let key = DataKey::BorrowerProfile(borrower.clone());
        let mut profile: BorrowerProfile = runtime::persistent(&env).get(&key)
            .expect("Profile not found");

        profile.set_frozen(false);
        profile.freeze_reason = String::from_str(&env, "");
        runtime::persistent(&env).set(&key, &profile);

        env.events().publish(
            (symbol_short!("rep"), symbol_short!("freeze")),
            (borrower, false),
        );
    }

    pub fn is_frozen(env: Env, borrower: Address) -> bool {
        runtime::extend_instance(&env);
        Self::get_profile(env, borrower).is_frozen()
    }

    pub fn is_active(env: Env, borrower: Address) -> bool {
        runtime::extend_instance(&env);
        Self::get_profile(env, borrower).is_active()
    }

    pub fn is_verified(env: Env, borrower: Address) -> bool {
        runtime::extend_instance(&env);
        Self::get_profile(env, borrower).is_verified()
    }

    pub fn get_profile_flags(env: Env, borrower: Address) -> u32 {
        runtime::extend_instance(&env);
        Self::get_profile(env, borrower).flags
    }

    pub fn set_verified(env: Env, admin: Address, borrower: Address, verified: bool) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        admin.require_auth();
        Self::assert_admin(&env, &admin);

        let key = DataKey::BorrowerProfile(borrower.clone());
        let mut profile: BorrowerProfile = runtime::persistent(&env).get(&key)
            .expect("Profile not found");

        profile.set_verified(verified);
        runtime::persistent(&env).set(&key, &profile);
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    /// Returns (points_delta, is_default_event, is_repaid_event).
    fn event_info(event: &ReputationEvent) -> (i32, bool, bool) {
        match event {
            ReputationEvent::TestLoanRepaid => (50, false, true),
            ReputationEvent::LoanRepaidOnTime => (20, false, true),
            ReputationEvent::LoanPaidEarly => (30, false, true),
            ReputationEvent::LoanLate1Day => (-5, false, false),
            ReputationEvent::LoanLate7Days => (-50, false, false),
            ReputationEvent::LoanDefaulted => (-100, true, false),
            ReputationEvent::LateWarning => (-50, false, false),
        }
    }

    fn score_to_tier(score: i128) -> ReputationTier {
        if score < 50 {
            ReputationTier::None
        } else if score < 150 {
            ReputationTier::Beginner
        } else if score < 500 {
            ReputationTier::Silver
        } else if score < 1000 {
            ReputationTier::Gold
        } else {
            ReputationTier::Platinum
        }
    }

    fn tier_max_loan(tier: &ReputationTier) -> i128 {
        match tier {
            ReputationTier::None => 1_000_0000000,       // 1,000 XLM
            ReputationTier::Beginner => 2_000_0000000,   // 2,000 XLM
            ReputationTier::Silver => 5_000_0000000,     // 5,000 XLM
            ReputationTier::Gold => 10_000_0000000,      // 10,000 XLM
            ReputationTier::Platinum => 100_000_0000000, // 100,000 XLM
        }
    }

    fn tier_index(tier: &ReputationTier) -> u32 {
        match tier {
            ReputationTier::None => 0,
            ReputationTier::Beginner => 1,
            ReputationTier::Silver => 2,
            ReputationTier::Gold => 3,
            ReputationTier::Platinum => 4,
        }
    }

    fn tier_interest_rate(tier: &ReputationTier) -> u32 {
        match tier {
            ReputationTier::None => 1500,     // 15.00 %
            ReputationTier::Beginner => 1300, // 13.00 %
            ReputationTier::Silver => 1200,   // 12.00 %
            ReputationTier::Gold => 1000,     // 10.00 %
            ReputationTier::Platinum => 800,  //  8.00 %
        }
    }

    /// Map a normalised credit score (0..=MAX_ORACLE_SCORE) to a max-loan boost
    /// in basis-points, linearly, capped at `MAX_LIMIT_BOOST_BPS`.
    /// e.g. score 1000 -> +100 %, score 500 -> +50 %, score 0 -> +0 %.
    fn score_to_boost_bps(credit_score: u32) -> u32 {
        let score = credit_score.min(MAX_ORACLE_SCORE);
        // score * MAX_LIMIT_BOOST_BPS / MAX_ORACLE_SCORE — both ≤ 10_000 so no u32 overflow.
        (score * MAX_LIMIT_BOOST_BPS) / MAX_ORACLE_SCORE
    }

    /// Apply a fresh oracle boost to a base limit. Returns `base` unchanged when
    /// there is no oracle record or the record is stale.
    fn apply_oracle_boost(env: &Env, borrower: &Address, base: i128) -> i128 {
        let key = DataKey::OracleData(borrower.clone());
        let data: OracleCreditData = match runtime::persistent(env).get(&key) {
            Some(d) => d,
            None => return base,
        };
        if env.ledger().timestamp() > data.updated_at + ORACLE_VALIDITY_SECONDS {
            return base; // stale — ignore
        }
        // base ≤ 1e12, boost_bps ≤ 10_000 → product ≤ 1e16, well within i128.
        let boost = base * (data.loan_limit_boost_bps as i128) / 10_000;
        base + boost
    }

    fn assert_oracle(env: &Env, caller: &Address) {
        let oracle: Address = env
            .storage()
            .instance()
            .get(&DataKey::Oracle)
            .expect("Oracle not configured");
        if *caller != oracle {
            panic!("Unauthorised: caller is not the registered oracle");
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

    /// Record a historical score checkpoint for `borrower` at current ledger sequence.
    /// Deduplicates multiple score changes occurring in the same ledger by updating
    /// the last checkpoint's score.
    fn write_checkpoint(env: &Env, borrower: &Address, new_score: i128) {
        let current_ledger = env.ledger().sequence();
        let key = DataKey::Checkpoints(borrower.clone());
        let mut checkpoints: Vec<ReputationCheckpoint> = runtime::persistent(env).get(&key)
            .unwrap_or_else(|| Vec::new(env));

        let len = checkpoints.len();
        if len > 0 {
            let last = checkpoints.get(len - 1).unwrap();
            if last.ledger == current_ledger {
                checkpoints.set(
                    len - 1,
                    ReputationCheckpoint {
                        ledger: current_ledger,
                        score: new_score,
                    },
                );
                runtime::persistent(env).set(&key, &checkpoints);
                return;
            }
        }

        checkpoints.push_back(ReputationCheckpoint {
            ledger: current_ledger,
            score: new_score,
        });
        runtime::persistent(env).set(&key, &checkpoints);
    }
}

#[cfg(test)]
mod test;

#![no_std]
#![allow(clippy::too_many_arguments)]
//! TrustLend DAO Governance
//!
//! Decentralizes changes to platform parameters — starting with the lending
//! platform fee. Members propose a new fee, vote with **reputation-weighted**
//! voting power (read from the BorrowerReputationContract), and once a proposal
//! passes quorum it can be executed permissionlessly. Execution performs a
//! cross-contract call into the LendingContract's `set_platform_fee_bps`, which
//! only accepts calls from this governance contract — so the fee can change by
//! *vote only*.

use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, vec, Address, BytesN, Env, IntoVal, Symbol,
    Val, Vec,
};

// ─── Types ────────────────────────────────────────────────────────────────────

#[contracttype]
#[derive(Clone, Eq, PartialEq)]
#[cfg_attr(test, derive(Debug))]
pub enum ProposalStatus {
    /// Voting is open.
    Active,
    /// Voting closed, quorum met and votes_for > votes_against.
    Passed,
    /// Voting closed, quorum unmet or rejected.
    Rejected,
    /// Passed and enacted on the lending contract.
    Executed,
}

/// What a proposal changes. Extensible — fee governance is the first parameter.
#[contracttype]
#[derive(Clone, Eq, PartialEq)]
#[cfg_attr(test, derive(Debug))]
pub enum ProposalKind {
    /// Set the lending platform fee (basis-points of interest).
    SetPlatformFeeBps,
}

#[contracttype]
#[derive(Clone)]
pub struct Proposal {
    pub id: u32,
    pub proposer: Address,
    pub kind: ProposalKind,
    /// Proposed parameter value (for SetPlatformFeeBps: the new fee in bps).
    pub new_value: u32,
    /// Sum of reputation-weighted voting power in favour.
    pub votes_for: i128,
    /// Sum of reputation-weighted voting power against.
    pub votes_against: i128,
    pub created_at: u64,
    /// Ledger timestamp when voting closes.
    pub end_at: u64,
    pub status: ProposalStatus,
    /// Ledger sequence snapshot at proposal creation for voting power checkpointing.
    pub snapshot_ledger: u32,
    /// Earliest timestamp at which this proposal may be executed (0 until passed).
    pub eta: u64,
}

/// Immutable-ish governance configuration (admin can re-init only once).
#[contracttype]
#[derive(Clone)]
pub struct GovConfig {
    pub admin: Address,
    /// LendingContract whose fee this DAO controls.
    pub lending: Address,
    /// ReputationContract used to weight votes.
    pub reputation: Address,
    /// Voting window length in seconds.
    pub voting_period_secs: u64,
    /// Minimum total voting power (for + against) required for a proposal to pass.
    pub quorum_votes: i128,
    /// Minimum reputation a member needs to open a proposal.
    pub min_proposer_power: i128,
    /// Hard cap on a proposable fee (bps). Mirrors the lending safety cap.
    pub max_fee_bps: u32,
    /// Minimum timelock delay in seconds between proposal passage and execution.
    pub timelock_delay_secs: u64,
}

#[contracttype]
pub enum DataKey {
    Config,
    ProposalCount,
    Proposal(u32),
    /// Records that `voter` has voted on proposal `id`.
    HasVoted(u32, Address),
}

// ─── Contract ─────────────────────────────────────────────────────────────────

#[contract]
pub struct GovernanceContract;

#[path = "../../support/runtime.rs"]
mod runtime;

#[contractimpl]
impl GovernanceContract {
    // ── Init / config ──────────────────────────────────────────────────────────

    #[allow(clippy::too_many_arguments)]
    /// Soroban constructor: runs atomically as part of `stellar contract deploy`
    /// (`-- <constructor args>`), so the contract is never live in an
    /// uninitialised state that a third party could front-run to claim
    /// admin rights (issue #352). There is no public `initialize`.
    pub fn __constructor(
        env: Env,
        admin: Address,
        lending: Address,
        reputation: Address,
        voting_period_secs: u64,
        quorum_votes: i128,
        min_proposer_power: i128,
        max_fee_bps: u32,
        timelock_delay_secs: u64,
    ) {
        runtime::extend_instance(&env);
        if voting_period_secs == 0 {
            panic!("voting_period_secs must be positive");
        }
        if timelock_delay_secs == 0 {
            panic!("timelock_delay_secs must be positive");
        }
        let config = GovConfig {
            admin,
            lending,
            reputation,
            voting_period_secs,
            quorum_votes,
            min_proposer_power,
            max_fee_bps,
            timelock_delay_secs,
        };
        env.storage().instance().set(&DataKey::Config, &config);
        env.storage().instance().set(&DataKey::ProposalCount, &0u32);
    }

    /// Upgrade the contract's code while preserving its storage.
    pub fn upgrade(env: Env, caller: Address, new_wasm_hash: BytesN<32>) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        let config = Self::config(&env);
        if caller != config.admin {
            panic!("Unauthorised caller");
        }
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }

    pub fn get_config(env: Env) -> GovConfig {
        runtime::extend_instance(&env);
        Self::config(&env)
    }

    /// Reputation-weighted voting power of an account (0 if no profile).
    pub fn get_voting_power(env: Env, account: Address) -> i128 {
        runtime::extend_instance(&env);
        Self::voting_power(&env, &account)
    }

    /// Reputation-weighted voting power of an account at a specific ledger sequence.
    pub fn get_voting_power_at(env: Env, account: Address, ledger: u32) -> i128 {
        runtime::extend_instance(&env);
        Self::voting_power_at(&env, &account, ledger)
    }

    /// Whether the execution timelock has elapsed for a passed proposal.
    pub fn is_timelock_expired(env: Env, proposal_id: u32) -> bool {
        runtime::extend_instance(&env);
        let proposal = Self::get_proposal(env.clone(), proposal_id);
        if proposal.status != ProposalStatus::Passed {
            return false;
        }
        env.ledger().timestamp() >= proposal.eta
    }

    // ── Proposing ────────────────────────────────────────────────────────────────

    /// Open a proposal to set the platform fee to `new_fee_bps`.
    /// The proposer must hold at least `min_proposer_power` reputation.
    pub fn propose_fee_change(env: Env, proposer: Address, new_fee_bps: u32) -> u32 {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        proposer.require_auth();
        let config = Self::config(&env);

        if new_fee_bps > config.max_fee_bps {
            panic!("Proposed fee exceeds max_fee_bps");
        }
        let power = Self::voting_power(&env, &proposer);
        if power < config.min_proposer_power {
            panic!("Insufficient reputation to propose");
        }

        let count: u32 = env
            .storage()
            .instance()
            .get(&DataKey::ProposalCount)
            .unwrap_or(0);
        let id = count + 1;

        let now = env.ledger().timestamp();
        let current_ledger = env.ledger().sequence();
        let proposal = Proposal {
            id,
            proposer,
            kind: ProposalKind::SetPlatformFeeBps,
            new_value: new_fee_bps,
            votes_for: 0,
            votes_against: 0,
            created_at: now,
            end_at: now + config.voting_period_secs,
            status: ProposalStatus::Active,
            snapshot_ledger: current_ledger,
            eta: 0,
        };

        runtime::persistent(&env).set(&DataKey::Proposal(id), &proposal);
        env.storage().instance().set(&DataKey::ProposalCount, &id);

        env.events().publish(
            (symbol_short!("gov"), symbol_short!("propose")),
            (id, new_fee_bps),
        );
        id
    }

    // ── Voting ────────────────────────────────────────────────────────────────────

    /// Cast a reputation-weighted vote on an active proposal.
    /// `support = true` votes for, `false` votes against. One vote per account.
    pub fn vote(env: Env, voter: Address, proposal_id: u32, support: bool) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        voter.require_auth();

        let mut proposal = Self::get_proposal(env.clone(), proposal_id);
        if proposal.status != ProposalStatus::Active {
            panic!("Proposal is not open for voting");
        }
        if env.ledger().timestamp() > proposal.end_at {
            panic!("Voting period has ended");
        }

        let vote_key = DataKey::HasVoted(proposal_id, voter.clone());
        if runtime::persistent(&env).has(&vote_key) {
            panic!("Account has already voted");
        }

        let power = Self::voting_power_at(&env, &voter, proposal.snapshot_ledger);
        if power <= 0 {
            panic!("No voting power (need reputation)");
        }

        if support {
            proposal.votes_for += power;
        } else {
            proposal.votes_against += power;
        }

        runtime::persistent(&env).set(&vote_key, &true);
        runtime::persistent(&env).set(&DataKey::Proposal(proposal_id), &proposal);

        env.events().publish(
            (symbol_short!("gov"), symbol_short!("vote")),
            (proposal_id, voter, support, power),
        );
    }

    // ── Finalization & execution ────────────────────────────────────────────────

    /// Close voting and tally the result. Callable by anyone after `end_at`.
    pub fn finalize(env: Env, proposal_id: u32) -> ProposalStatus {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let mut proposal = Self::get_proposal(env.clone(), proposal_id);
        if proposal.status != ProposalStatus::Active {
            panic!("Proposal already finalized");
        }
        if env.ledger().timestamp() <= proposal.end_at {
            panic!("Voting period still open");
        }

        let config = Self::config(&env);
        let total = proposal.votes_for + proposal.votes_against;
        let quorum_met = total >= config.quorum_votes;
        let approved = proposal.votes_for > proposal.votes_against;

        if quorum_met && approved {
            proposal.status = ProposalStatus::Passed;
            proposal.eta = env.ledger().timestamp() + config.timelock_delay_secs;
        } else {
            proposal.status = ProposalStatus::Rejected;
            proposal.eta = 0;
        };
        runtime::persistent(&env).set(&DataKey::Proposal(proposal_id), &proposal);

        env.events().publish(
            (symbol_short!("gov"), symbol_short!("final")),
            (proposal_id, proposal.status.clone()),
        );
        proposal.status
    }

    /// Enact a passed proposal: cross-contract call into the LendingContract to
    /// change the fee. Permissionless — anyone can trigger execution once passed.
    pub fn execute(env: Env, proposal_id: u32) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let mut proposal = Self::get_proposal(env.clone(), proposal_id);
        if proposal.status != ProposalStatus::Passed {
            panic!("Only PASSED proposals can be executed");
        }

        let now = env.ledger().timestamp();
        if now < proposal.eta {
            panic!("Proposal timelock has not expired");
        }

        let config = Self::config(&env);

        // Cross-contract call: lending.set_platform_fee_bps(self, new_value).
        // The lending contract requires the caller == this governance address;
        // a contract automatically authorises sub-calls made on its own behalf.
        let args: Vec<Val> = vec![
            &env,
            env.current_contract_address().into_val(&env),
            proposal.new_value.into_val(&env),
        ];
        env.invoke_contract::<()>(
            &config.lending,
            &Symbol::new(&env, "set_platform_fee_bps"),
            args,
        );

        proposal.status = ProposalStatus::Executed;
        runtime::persistent(&env).set(&DataKey::Proposal(proposal_id), &proposal);

        env.events().publish(
            (symbol_short!("gov"), symbol_short!("execute")),
            (proposal_id, proposal.new_value),
        );
    }

    // ── Queries ──────────────────────────────────────────────────────────────────

    pub fn get_proposal(env: Env, proposal_id: u32) -> Proposal {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::Proposal(proposal_id))
            .expect("Proposal not found")
    }

    pub fn get_proposal_count(env: Env) -> u32 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::ProposalCount)
            .unwrap_or(0)
    }

    pub fn has_voted(env: Env, proposal_id: u32, account: Address) -> bool {
        runtime::extend_instance(&env);
        runtime::persistent(&env).has(&DataKey::HasVoted(proposal_id, account))
    }

    // ── Private helpers ────────────────────────────────────────────────────────

    fn config(env: &Env) -> GovConfig {
        env.storage()
            .instance()
            .get(&DataKey::Config)
            .expect("Contract not initialised")
    }

    /// Reputation-weighted voting power via cross-contract read.
    fn voting_power(env: &Env, account: &Address) -> i128 {
        let config = Self::config(env);
        let args: Vec<Val> = vec![env, account.into_val(env)];
        env.invoke_contract::<i128>(
            &config.reputation,
            &Symbol::new(env, "get_reputation_score"),
            args,
        )
    }

    /// Reputation-weighted voting power at a historical ledger sequence via cross-contract read.
    fn voting_power_at(env: &Env, account: &Address, ledger: u32) -> i128 {
        let config = Self::config(env);
        let args: Vec<Val> = vec![env, account.into_val(env), ledger.into_val(env)];
        match env.try_invoke_contract::<i128, soroban_sdk::Error>(
            &config.reputation,
            &Symbol::new(env, "get_past_reputation_score"),
            args,
        ) {
            Ok(Ok(score)) => score,
            _ => {
                // Fall back to real-time score if contract does not support historical queries
                Self::voting_power(env, account)
            }
        }
    }
}

#[cfg(test)]
mod test;

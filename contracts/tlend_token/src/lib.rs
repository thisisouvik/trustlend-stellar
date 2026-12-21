#![no_std]
//! TLEND — TrustLend DAO Governance Token
//!
//! A standard SEP-41 fungible token (the same interface implemented by the
//! Stellar Asset Contract), so TLEND is usable anywhere the codebase already
//! expects a `token::Client` (vesting payouts, airdrop claims, treasury
//! transfers, …). Admin-gated minting is the only extension beyond the core
//! transfer/allowance/burn interface.

use soroban_sdk::{
    contract, contractimpl, contracttype, token, Address, BytesN, Env, MuxedAddress, String,
};

mod events;

#[cfg(test)]
mod test;

/// Maximum total supply of TLEND tokens (100,000,000 TLEND with 7 decimals = 1,000,000,000,000,000 raw units).
pub const MAX_TOTAL_SUPPLY: i128 = 1_000_000_000_000_000;
pub const MAX_SUPPLY: i128 = MAX_TOTAL_SUPPLY;

// ─── Types & Storage ─────────────────────────────────────────────────────────

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AllowanceValue {
    pub amount: i128,
    pub expiration_ledger: u32,
}

#[contracttype]
pub enum DataKey {
    Admin,
    Decimals,
    Name,
    Symbol,
    TotalSupply,
    Balance(Address),
    Allowance(Address, Address),
    /// Whether `id` is authorised to use its balance. Absent == authorised.
    Authorized(Address),
}

// ─── TlendTokenContract ──────────────────────────────────────────────────────

#[contract]
pub struct TlendTokenContract;

#[path = "../../support/runtime.rs"]
mod runtime;

#[contractimpl]
impl TlendTokenContract {
    /// Soroban constructor: runs atomically as part of `stellar contract deploy`
    /// (`-- <constructor args>`), so the contract is never live in an
    /// uninitialised state that a third party could front-run to claim
    /// admin rights (issue #352). There is no public `initialize`.
    ///
    /// `decimals`/`name`/`symbol` are immutable token metadata.
    pub fn __constructor(env: Env, admin: Address, decimals: u32, name: String, symbol: String) {
        runtime::extend_instance(&env);
        if decimals > 18 {
            panic!("Decimals must be <= 18");
        }

        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::Decimals, &decimals);
        env.storage().instance().set(&DataKey::Name, &name);
        env.storage().instance().set(&DataKey::Symbol, &symbol);
        env.storage().instance().set(&DataKey::TotalSupply, &0i128);
    }

    /// Upgrade the contract's code while preserving its storage.
    pub fn upgrade(env: Env, caller: Address, new_wasm_hash: BytesN<32>) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        let admin = Self::read_admin(&env);
        if caller != admin {
            panic!("Unauthorised caller");
        }
        env.deployer()
            .update_current_contract(soroban_sdk::ContractExecutable::Wasm(new_wasm_hash));
    }

    pub fn total_supply(env: Env) -> i128 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::TotalSupply)
            .unwrap_or(0)
    }

    pub fn max_supply(_env: Env) -> i128 {
        MAX_TOTAL_SUPPLY
    }

    // ── Internal helpers ─────────────────────────────────────────────────────

    fn read_admin(env: &Env) -> Address {
        env.storage()
            .instance()
            .get(&DataKey::Admin)
            .expect("TLEND not initialised")
    }

    fn read_balance(env: &Env, id: &Address) -> i128 {
        runtime::persistent(env).get(&DataKey::Balance(id.clone()))
            .unwrap_or(0)
    }

    fn write_balance(env: &Env, id: &Address, amount: i128) {
        runtime::persistent(env).set(&DataKey::Balance(id.clone()), &amount);
    }

    fn spend_balance(env: &Env, id: &Address, amount: i128) {
        let balance = Self::read_balance(env, id);
        if balance < amount {
            panic!("Insufficient balance");
        }
        Self::write_balance(env, id, balance - amount);
    }

    fn receive_balance(env: &Env, id: &Address, amount: i128) {
        let balance = Self::read_balance(env, id);
        Self::write_balance(env, id, balance + amount);
    }

    fn read_allowance(env: &Env, from: &Address, spender: &Address) -> AllowanceValue {
        let key = DataKey::Allowance(from.clone(), spender.clone());
        match env.storage().temporary().get::<_, AllowanceValue>(&key) {
            Some(allowance) if allowance.expiration_ledger >= env.ledger().sequence() => allowance,
            _ => AllowanceValue {
                amount: 0,
                expiration_ledger: 0,
            },
        }
    }

    fn write_allowance(
        env: &Env,
        from: &Address,
        spender: &Address,
        amount: i128,
        expiration_ledger: u32,
    ) {
        if amount > 0 && expiration_ledger < env.ledger().sequence() {
            panic!("Expiration ledger is in the past");
        }
        let key = DataKey::Allowance(from.clone(), spender.clone());
        env.storage().temporary().set(
            &key,
            &AllowanceValue {
                amount,
                expiration_ledger,
            },
        );
    }

    fn spend_allowance(env: &Env, from: &Address, spender: &Address, amount: i128) {
        let allowance = Self::read_allowance(env, from, spender);
        if allowance.amount < amount {
            panic!("Insufficient allowance");
        }
        if amount > 0 {
            Self::write_allowance(
                env,
                from,
                spender,
                allowance.amount - amount,
                allowance.expiration_ledger,
            );
        }
    }

    fn check_authorized(env: &Env, id: &Address) {
        let authorized: bool = runtime::persistent(env).get(&DataKey::Authorized(id.clone()))
            .unwrap_or(true);
        if !authorized {
            panic!("Account is not authorised to hold or transfer TLEND");
        }
    }

    fn check_non_negative_amount(amount: i128) {
        if amount < 0 {
            panic!("Amount must be non-negative");
        }
    }
}

// ─── SEP-41 core token interface ─────────────────────────────────────────────

#[contractimpl]
impl token::TokenInterface for TlendTokenContract {
    fn allowance(env: Env, from: Address, spender: Address) -> i128 {
        runtime::extend_instance(&env);
        Self::read_allowance(&env, &from, &spender).amount
    }

    fn approve(env: Env, from: Address, spender: Address, amount: i128, expiration_ledger: u32) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        from.require_auth();
        Self::check_non_negative_amount(amount);

        Self::write_allowance(&env, &from, &spender, amount, expiration_ledger);
        events::Approval { from, spender, amount, expiration_ledger }.publish(&env);
    }

    fn balance(env: Env, id: Address) -> i128 {
        runtime::extend_instance(&env);
        Self::read_balance(&env, &id)
    }

    fn transfer(env: Env, from: Address, to: MuxedAddress, amount: i128) {
        let to_muxed_id = to.id();
        let to = to.address();
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        from.require_auth();
        Self::check_non_negative_amount(amount);
        Self::check_authorized(&env, &from);
        Self::check_authorized(&env, &to);

        Self::spend_balance(&env, &from, amount);
        Self::receive_balance(&env, &to, amount);
        if let Some(to_muxed_id) = to_muxed_id {
            events::MuxedTransfer { from, to, amount, to_muxed_id }.publish(&env);
        } else {
            events::Transfer { from, to, amount }.publish(&env);
        }
    }

    fn transfer_from(env: Env, spender: Address, from: Address, to: Address, amount: i128) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        spender.require_auth();
        Self::check_non_negative_amount(amount);
        Self::check_authorized(&env, &from);
        Self::check_authorized(&env, &to);

        Self::spend_allowance(&env, &from, &spender, amount);
        Self::spend_balance(&env, &from, amount);
        Self::receive_balance(&env, &to, amount);
        events::Transfer { from, to, amount }.publish(&env);
    }

    fn burn(env: Env, from: Address, amount: i128) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        from.require_auth();
        Self::check_non_negative_amount(amount);
        Self::check_authorized(&env, &from);

        Self::spend_balance(&env, &from, amount);
        let supply = Self::total_supply(env.clone());
        env.storage()
            .instance()
            .set(&DataKey::TotalSupply, &(supply - amount));
        events::Burn { from, amount }.publish(&env);
    }

    fn burn_from(env: Env, spender: Address, from: Address, amount: i128) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        spender.require_auth();
        Self::check_non_negative_amount(amount);
        Self::check_authorized(&env, &from);

        Self::spend_allowance(&env, &from, &spender, amount);
        Self::spend_balance(&env, &from, amount);
        let supply = Self::total_supply(env.clone());
        env.storage()
            .instance()
            .set(&DataKey::TotalSupply, &(supply - amount));
        events::Burn { from, amount }.publish(&env);
    }

    fn decimals(env: Env) -> u32 {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Decimals)
            .expect("TLEND not initialised")
    }

    fn name(env: Env) -> String {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Name)
            .expect("TLEND not initialised")
    }

    fn symbol(env: Env) -> String {
        runtime::extend_instance(&env);
        env.storage()
            .instance()
            .get(&DataKey::Symbol)
            .expect("TLEND not initialised")
    }
}

// ─── Admin (Stellar Asset) interface ─────────────────────────────────────────

#[contractimpl]
impl TlendTokenContract {
    pub fn set_admin(env: Env, new_admin: Address) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let admin = Self::read_admin(&env);
        admin.require_auth();

        env.storage().instance().set(&DataKey::Admin, &new_admin);
        events::AdminSet { admin, new_admin }.publish(&env);
    }

    pub fn admin(env: Env) -> Address {
        runtime::extend_instance(&env);
        Self::read_admin(&env)
    }

    pub fn set_authorized(env: Env, id: Address, authorize: bool) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let admin = Self::read_admin(&env);
        admin.require_auth();

        runtime::persistent(&env).set(&DataKey::Authorized(id.clone()), &authorize);
        events::AuthorizationSet { id, authorize }.publish(&env);
    }

    pub fn authorized(env: Env, id: Address) -> bool {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::Authorized(id))
            .unwrap_or(true)
    }

    pub fn mint(env: Env, to: Address, amount: i128) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let admin = Self::read_admin(&env);
        admin.require_auth();
        Self::check_non_negative_amount(amount);
        Self::check_authorized(&env, &to);

        let supply = Self::total_supply(env.clone());
        let new_supply = supply.checked_add(amount).expect("Total supply overflow");
        if new_supply > MAX_TOTAL_SUPPLY {
            panic!("Total supply exceeds maximum cap");
        }

        Self::receive_balance(&env, &to, amount);
        env.storage()
            .instance()
            .set(&DataKey::TotalSupply, &new_supply);
        events::Mint { admin, to, amount }.publish(&env);
    }

    pub fn clawback(env: Env, from: Address, amount: i128) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        let admin = Self::read_admin(&env);
        admin.require_auth();
        Self::check_non_negative_amount(amount);

        Self::spend_balance(&env, &from, amount);
        let supply = Self::total_supply(env.clone());
        env.storage()
            .instance()
            .set(&DataKey::TotalSupply, &(supply - amount));
        events::Clawback { admin, from, amount }.publish(&env);
    }
}

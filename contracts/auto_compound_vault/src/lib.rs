#![no_std]
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, token, Address, Env, BytesN,
};

#[cfg(test)]
mod test;

// ─── Constants & Data Keys ──────────────────────────────────────────────────

pub const DEFAULT_HARVEST_FEE_BPS: u32 = 100; // 1%
pub const MAX_HARVEST_FEE_BPS: u32 = 1000; // 10%
pub const PRECISION: i128 = 10_000_000; // 1.0000000 precision scaling factor

/// Virtual shares and virtual assets added to both sides of every share/asset
/// conversion (ERC-4626 "virtual offset" mitigation, issue #419).
///
/// The vault behaves as if `VIRTUAL_OFFSET` shares backed by `VIRTUAL_OFFSET`
/// asset units always existed. Because they start at a 1:1 ratio, honest
/// deposits still mint shares 1:1 at the initial exchange rate, but the
/// classic first-depositor inflation attack stops working:
///
/// * A donation `D` can only raise the price of one share to roughly
///   `D / VIRTUAL_OFFSET`. After a 10,000 XLM donation only deposits of about
///   0.01 XLM or less fail to mint a share, and rounding loss per deposit is
///   at most the value of one share.
/// * Almost all of the donation accrues to the virtual shares rather than the
///   attacker's own shares, so the attack costs the attacker roughly the
///   whole donation.
///
/// The virtual shares are never redeemable, so they can only leave a dust
/// amount of assets in the vault; they never make it insolvent.
pub const VIRTUAL_OFFSET: i128 = 1_000_000; // 0.1 XLM (7 decimals)

#[contracttype]
pub enum DataKey {
    Admin,
    AssetToken,
    LendingContract,
    HarvestFeeBps,
    TotalShares,
    TotalManagedAssets,
    UserShares(Address),
    /// Addresses (besides the admin) allowed to call `harvest`.
    Keeper(Address),
}

// ─── AutoCompoundVaultContract ───────────────────────────────────────────────
//
// Solvency invariant: `TotalManagedAssets` never exceeds the vault's actual
// balance of the asset token. Every increase is backed by tokens that are
// measured arriving at the vault (`deposit` credits the observed balance delta,
// `harvest` only recognises `balance - TotalManagedAssets`), and no caller can
// supply an amount the vault takes on trust.
//
// Share/asset conversions include `VIRTUAL_OFFSET` virtual shares and assets
// and always round down in favour of the vault, which keeps
// `TotalManagedAssets >= TotalShares`; redemptions therefore never pay out
// more than `TotalManagedAssets`.

#[contract]
pub struct AutoCompoundVaultContract;

#[path = "../../support/runtime.rs"]
mod runtime;

#[contractimpl]
impl AutoCompoundVaultContract {
    /// Soroban constructor: runs atomically as part of `stellar contract deploy`
    /// (`-- <constructor args>`), so the contract is never live in an
    /// uninitialised state that a third party could front-run to claim
    /// admin rights (issue #352). There is no public `initialize`.
    pub fn __constructor(
        env: Env,
        admin: Address,
        asset_token: Address,
        lending_contract: Address,
        harvest_fee_bps: u32,
    ) {
        runtime::extend_instance(&env);
        if harvest_fee_bps > MAX_HARVEST_FEE_BPS {
            panic!("Harvest fee exceeds max limit");
        }

        env.storage().instance().set(&DataKey::Admin, &admin);
        env.storage().instance().set(&DataKey::AssetToken, &asset_token);
        env.storage().instance().set(&DataKey::LendingContract, &lending_contract);
        env.storage().instance().set(&DataKey::HarvestFeeBps, &harvest_fee_bps);
        env.storage().instance().set(&DataKey::TotalShares, &0i128);
        env.storage().instance().set(&DataKey::TotalManagedAssets, &0i128);
    }

    /// Lenders deposit underlying asset tokens into the vault and receive vault shares.
    pub fn deposit(env: Env, from: Address, amount: i128) -> i128 {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        from.require_auth();

        if amount <= 0 {
            panic!("Deposit amount must be positive");
        }

        let asset_token = Self::get_asset_token(env.clone());
        let token_client = token::Client::new(&env, &asset_token);
        let vault = env.current_contract_address();

        // Credit what actually arrived, not what the caller claims to send.
        let balance_before = token_client.balance(&vault);
        token_client.transfer(&from, &vault, &amount);
        let received = token_client.balance(&vault) - balance_before;
        if received <= 0 {
            panic!("Deposit transferred no assets");
        }

        let total_shares = Self::get_total_shares(env.clone());
        let total_managed = Self::get_total_managed_assets(env.clone());

        // Rounds down in favour of the vault. The virtual offset keeps this
        // well-defined for an empty vault and bounds the exchange rate a
        // donation can force (see `VIRTUAL_OFFSET`).
        let shares = Self::assets_to_shares(received, total_shares, total_managed);

        if shares <= 0 {
            panic!("Deposit yielded zero shares");
        }

        let current_user_shares = Self::get_shares_of(env.clone(), from.clone());
        let new_user_shares = current_user_shares + shares;

        runtime::persistent(&env).set(&DataKey::UserShares(from.clone()), &new_user_shares);
        env.storage().instance().set(&DataKey::TotalShares, &(total_shares + shares));
        env.storage().instance().set(&DataKey::TotalManagedAssets, &(total_managed + received));

        env.events().publish(
            (symbol_short!("vault"), symbol_short!("deposit")),
            (from, received, shares),
        );

        shares
    }

    /// Lenders redeem vault shares for underlying principal + compounded interest.
    pub fn withdraw(env: Env, from: Address, shares: i128) -> i128 {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        from.require_auth();

        if shares <= 0 {
            panic!("Share count must be positive");
        }

        let user_shares = Self::get_shares_of(env.clone(), from.clone());
        if user_shares < shares {
            panic!("Insufficient shares balance");
        }

        let total_shares = Self::get_total_shares(env.clone());
        let total_managed = Self::get_total_managed_assets(env.clone());

        // Rounds down in favour of the vault.
        let amount = Self::shares_to_assets(shares, total_shares, total_managed);
        if amount <= 0 {
            panic!("Shares yield zero asset payout");
        }

        let new_user_shares = user_shares - shares;
        if new_user_shares == 0 {
            env.storage().persistent().remove(&DataKey::UserShares(from.clone()));
        } else {
            runtime::persistent(&env).set(&DataKey::UserShares(from.clone()), &new_user_shares);
        }

        env.storage().instance().set(&DataKey::TotalShares, &(total_shares - shares));
        env.storage().instance().set(&DataKey::TotalManagedAssets, &(total_managed - amount));

        let asset_token = Self::get_asset_token(env.clone());
        token::Client::new(&env, &asset_token).transfer(
            &env.current_contract_address(),
            &from,
            &amount,
        );

        env.events().publish(
            (symbol_short!("vault"), symbol_short!("withdraw")),
            (from, shares, amount),
        );

        amount
    }

    /// Compound yield that has actually arrived in the vault.
    ///
    /// Restricted to the admin and admin-registered keepers (`set_keeper`).
    /// The yield is not supplied by the caller: it is measured as the vault's
    /// asset balance in excess of `TotalManagedAssets` (repaid interest,
    /// rewards or any other tokens sent to the vault). The caller receives
    /// `harvest_fee_bps` of that real yield as a keeper reward and the rest is
    /// added to `TotalManagedAssets`, raising the share exchange rate.
    ///
    /// Afterwards `TotalManagedAssets` equals the vault's token balance, so
    /// the same yield cannot be harvested twice and the fee can never exceed
    /// tokens the vault really holds beyond depositors' principal.
    pub fn harvest(env: Env, caller: Address) -> i128 {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        Self::require_harvester(&env, &caller);

        let total_shares = Self::get_total_shares(env.clone());
        if total_shares == 0 {
            panic!("No active deposits in vault");
        }

        let asset_token = Self::get_asset_token(env.clone());
        let token_client = token::Client::new(&env, &asset_token);
        let vault = env.current_contract_address();

        let current_managed = Self::get_total_managed_assets(env.clone());
        let yield_amount = token_client.balance(&vault) - current_managed;
        if yield_amount <= 0 {
            panic!("No harvestable yield");
        }

        let harvest_fee_bps = Self::get_harvest_fee_bps(env.clone());
        let fee = (yield_amount * (harvest_fee_bps as i128)) / 10_000;
        let reinvest = yield_amount - fee;
        let new_managed = current_managed + reinvest;

        // Effects before the external token call.
        env.storage().instance().set(&DataKey::TotalManagedAssets, &new_managed);

        if fee > 0 {
            token_client.transfer(&vault, &caller, &fee);
        }

        if new_managed > token_client.balance(&vault) {
            panic!("Managed assets exceed vault reserves");
        }

        env.events().publish(
            (symbol_short!("vault"), symbol_short!("harvest")),
            (caller, yield_amount, fee, reinvest),
        );

        reinvest
    }

    /// Yield currently sitting in the vault that `harvest` would recognise.
    pub fn get_pending_yield(env: Env) -> i128 {
        runtime::extend_instance(&env);
        let asset_token = Self::get_asset_token(env.clone());
        let balance = token::Client::new(&env, &asset_token).balance(&env.current_contract_address());
        (balance - Self::get_total_managed_assets(env)).max(0)
    }

    /// Admin-only: grant or revoke permission to call `harvest`.
    pub fn set_keeper(env: Env, caller: Address, keeper: Address, enabled: bool) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        let admin = Self::get_admin(env.clone());
        if caller != admin {
            panic!("Unauthorised caller");
        }

        let key = DataKey::Keeper(keeper.clone());
        if enabled {
            runtime::persistent(&env).set(&key, &true);
        } else {
            env.storage().persistent().remove(&key);
        }

        env.events().publish(
            (symbol_short!("vault"), symbol_short!("keeper")),
            (keeper, enabled),
        );
    }

    pub fn is_keeper(env: Env, keeper: Address) -> bool {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::Keeper(keeper)).unwrap_or(false)
    }

    // ── Getters & Admin Config ───────────────────────────────────────────────

    pub fn get_admin(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage().instance().get(&DataKey::Admin).expect("Vault not initialised")
    }

    pub fn get_asset_token(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage().instance().get(&DataKey::AssetToken).expect("Vault not initialised")
    }

    pub fn get_lending_contract(env: Env) -> Address {
        runtime::extend_instance(&env);
        env.storage().instance().get(&DataKey::LendingContract).expect("Vault not initialised")
    }

    pub fn get_harvest_fee_bps(env: Env) -> u32 {
        runtime::extend_instance(&env);
        env.storage().instance().get(&DataKey::HarvestFeeBps).unwrap_or(DEFAULT_HARVEST_FEE_BPS)
    }

    pub fn set_harvest_fee_bps(env: Env, caller: Address, fee_bps: u32) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        let admin = Self::get_admin(env.clone());
        if caller != admin {
            panic!("Unauthorised caller");
        }
        if fee_bps > MAX_HARVEST_FEE_BPS {
            panic!("Harvest fee exceeds max limit");
        }
        env.storage().instance().set(&DataKey::HarvestFeeBps, &fee_bps);
    }

    pub fn get_total_shares(env: Env) -> i128 {
        runtime::extend_instance(&env);
        env.storage().instance().get(&DataKey::TotalShares).unwrap_or(0)
    }

    pub fn get_total_managed_assets(env: Env) -> i128 {
        runtime::extend_instance(&env);
        env.storage().instance().get(&DataKey::TotalManagedAssets).unwrap_or(0)
    }

    pub fn get_shares_of(env: Env, user: Address) -> i128 {
        runtime::extend_instance(&env);
        runtime::persistent(&env).get(&DataKey::UserShares(user)).unwrap_or(0)
    }

    pub fn get_user_asset_balance(env: Env, user: Address) -> i128 {
        runtime::extend_instance(&env);
        let total_shares = Self::get_total_shares(env.clone());
        if total_shares == 0 {
            return 0;
        }
        let user_shares = Self::get_shares_of(env.clone(), user);
        let total_managed = Self::get_total_managed_assets(env);
        Self::shares_to_assets(user_shares, total_shares, total_managed)
    }

    /// Assets per share scaled by `PRECISION`, including the virtual offset,
    /// i.e. the rate `deposit` and `withdraw` actually use.
    pub fn get_exchange_rate(env: Env) -> i128 {
        runtime::extend_instance(&env);
        let total_shares = Self::get_total_shares(env.clone());
        let total_managed = Self::get_total_managed_assets(env);
        ((total_managed + VIRTUAL_OFFSET) * PRECISION) / (total_shares + VIRTUAL_OFFSET)
    }

    /// Shares minted for `assets`, rounded down.
    fn assets_to_shares(assets: i128, total_shares: i128, total_managed: i128) -> i128 {
        (assets * (total_shares + VIRTUAL_OFFSET)) / (total_managed + VIRTUAL_OFFSET)
    }

    /// Assets redeemed for `shares`, rounded down.
    fn shares_to_assets(shares: i128, total_shares: i128, total_managed: i128) -> i128 {
        (shares * (total_managed + VIRTUAL_OFFSET)) / (total_shares + VIRTUAL_OFFSET)
    }

    fn require_harvester(env: &Env, caller: &Address) {
        if *caller != Self::get_admin(env.clone()) && !Self::is_keeper(env.clone(), caller.clone()) {
            panic!("Unauthorised harvester");
        }
    }

    pub fn upgrade(env: Env, caller: Address, new_wasm_hash: BytesN<32>) {
        runtime::extend_instance(&env);
        let _guard = runtime::lock(&env);
        caller.require_auth();
        let admin = Self::get_admin(env.clone());
        if caller != admin {
            panic!("Unauthorised caller");
        }
        env.deployer().update_current_contract_wasm(new_wasm_hash);
    }
}

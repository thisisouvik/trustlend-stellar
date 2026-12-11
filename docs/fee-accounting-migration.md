# Collateral reserves and settled-interest fees

The scheduled fee's interest basis is fixed at loan creation (or at migration
for a historical loan). Floating-rate changes do not reprice interest already
paid: subsequent fees use the original ratio and remain capped at the scheduled
fee. A lower final interest payment earns only its proportional fee; a higher
rate cannot increase the scheduled cap. Migration cannot reconstruct a loan's
rate history, so it uses that loan's current interest as its future fee basis.

Loan requests store their scheduled `platform_fee` but do not earn it. The
admin's existing `record_payment` entry point confirms payments after Horizon
settlement; it does not move payment tokens itself. Repayments retire principal
first. The cumulative fee is the scheduled fee multiplied by the fraction of
interest settled, rounded down and capped at that scheduled fee. Only increases
over `LoanAccruedFee(loan_id)` enter `UncollectedFees`, so splitting payments
does not lose rounding remainders or charge the same interest twice.

An accrued amount is not sufficient to authorise collection. The lending pool
must actually hold that many fee tokens **in excess of collateral reserves**.
Confirmation of an off-chain payment without funding the pool does not make
deposited collateral available to the treasury.

## New deployments

The existing `__constructor` enables the new accounting for an empty contract.
Deposits increase `TotalCollateral(asset)`, withdrawals decrease it, and default
settlement subtracts only the amount actually seized. The constructor, replay
guard and flash-loan reentrancy checks remain in place.

## Existing deployments

After an upgrade, the readiness marker is absent. Loan creation, payment
recording, rate changes and fee collection are blocked until the administrator completes
`migrate_fee_accounting(admin, limit)`. Getters do not initialise or advance it.

1. Reconcile settlement with the backend and schedule the upgrade and migration
   during a maintenance window. Do not run payment/rate-update jobs while
   migrating. No deployment or production migration is part of this code change.
2. Call `migrate_fee_accounting` with a batch limit from 1 to 50. The first call
   snapshots `LoanCount` as the migration end, archives the old aggregate in
   `LegacyUncollectedFees`, clears the unearned fee ledger, and reserves the
   configured fee token's existing pool balance.
3. Repeat the call until `is_fee_accounting_ready()` is true. Each invocation
   touches at most `limit` historical loan IDs. `get_fee_migration_cursor()`
   reports progress. Historical settled fees seed per-loan baselines; they are
   not charged again when subsequent payments are recorded. A repeated call
   after completion is a no-op.
4. Resume the backend, ensuring any newly earned fees are actually funded into
   the lending pool before attempting collection.

### Conservative legacy reserves

Old `UserCollateral(address)` entries have no complete on-chain depositor index.
A list inferred from historical borrowers omits depositors who never borrowed.
An administrator declaring such a list complete cannot prove it is complete.

Consequently, an upgraded contract initially reserves the entire existing pool
balance of an asset, not a sum from supplied addresses. Unseen assets stay in
this conservative mode permanently: their balance is snapshotted on their first
collateral mutation, before an incoming deposit or outgoing withdrawal/seizure.
This includes non-borrowing depositors even if they first withdraw after the
loan migration finishes. Lazy initialisation is never disabled by the global
readiness marker, and no depositor backfill list is required.

This deliberately over-reserves any old fee funds, donations or unrelated
liquidity already mixed into an unindexed pool. Those pre-existing excess funds
are **not released for collection by this migration**. The old fee ledger
cannot establish how much was earned or already collected; treating it as a
withdrawal entitlement would recreate the collateral-drain risk. Reclaiming
such excess would require a separately reviewed reconciliation/migration, with
complete depositor evidence. Existing insolvency also requires reconciliation;
this change cannot recreate collateral already spent before the upgrade.

Unsupported-token sweeping follows the same reserve policy, including for an
asset first encountered by a sweep. It can transfer only the excess over both
the collateral reserve and any uncollected protocol fees. An asset's absence
from the whitelist does not prove that a legacy balance is unencumbered.

Normal deposits/withdrawals/default seizure remain available while the loan
pages are migrated and update the conservative reserve atomically. The final
page does not trust an address list, release a reserve, or overwrite token
balances. Soroban rollback also rolls back reserve updates when a token transfer
fails.

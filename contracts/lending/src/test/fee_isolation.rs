use super::*;

fn active_loan(
    env: &Env,
    client: &LendingContractClient,
    admin: &Address,
    borrower: &Address,
    asset: &Address,
) -> u32 {
    create_and_activate_loan(
        env,
        client,
        admin,
        borrower,
        asset,
        &InterestRateModel::Fixed,
    )
}

// Simulate the storage layout of a pre-upgrade contract. There is deliberately
// no depositor registry; the default depositor has no loan in several tests.
fn legacy_layout(env: &Env, id: &Address, asset: &Address, unearned_fees: i128) {
    env.as_contract(id, || {
        env.storage()
            .instance()
            .remove(&DataKey::FeeAccountingReady);
        env.storage()
            .persistent()
            .remove(&DataKey::TotalCollateral(asset.clone()));
        env.storage()
            .instance()
            .set(&DataKey::UncollectedFees, &unearned_fees);
    });
}

#[test]
fn requests_and_principal_payments_earn_no_fee() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    let loan_id = active_loan(&env, &client, &admin, &borrower, &asset);
    let loan = client.get_loan(&loan_id);
    assert!(loan.platform_fee > 0);
    assert_eq!(client.get_uncollected_fees(), 0);
    client.record_payment(&admin, &loan_id, &loan.amount);
    assert_eq!(client.get_uncollected_fees(), 0);
    let interest = loan.total_due - loan.amount;
    client.record_payment(&admin, &loan_id, &(interest / 2));
    assert_eq!(
        client.get_uncollected_fees(),
        loan.platform_fee * (interest / 2) / interest
    );
    client.record_payment(&admin, &loan_id, &loan.total_due); // overpayment is capped
    assert_eq!(client.get_uncollected_fees(), loan.platform_fee);
    assert!(client.try_record_payment(&admin, &loan_id, &1).is_err());
    assert_eq!(client.get_uncollected_fees(), loan.platform_fee);
}

#[test]
fn split_interest_rounding_matches_one_payment() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    let first = active_loan(&env, &client, &admin, &borrower, &asset);
    let second = active_loan(&env, &client, &admin, &borrower, &asset);
    let loan = client.get_loan(&first);
    let interest = loan.total_due - loan.amount;
    client.record_payment(&admin, &first, &loan.amount);
    client.record_payment(&admin, &first, &1);
    client.record_payment(&admin, &first, &(interest / 3));
    client.record_payment(&admin, &first, &(interest - interest / 3 - 1));
    assert_eq!(client.get_uncollected_fees(), loan.platform_fee);
    client.record_payment(&admin, &second, &loan.total_due);
    assert_eq!(client.get_uncollected_fees(), loan.platform_fee * 2);
}

#[test]
fn fee_collection_cannot_spend_deposited_collateral() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    let treasury = env.register(mock_treasury::MockTreasury, ());
    client.set_treasury(&admin, &treasury);
    client.set_fee_token(&admin, &asset);
    let loan_id = active_loan(&env, &client, &admin, &borrower, &asset);
    let loan = client.get_loan(&loan_id);
    client.record_payment(&admin, &loan_id, &loan.total_due);
    let tokens = token::Client::new(&env, &asset);
    assert!(client.try_collect_fees(&admin, &treasury).is_err());
    assert_eq!(tokens.balance(&id), SETUP_VAULT_DEPOSIT);
    assert_eq!(tokens.balance(&treasury), 0);
    assert_eq!(client.get_uncollected_fees(), loan.platform_fee);
    mint_tokens(&env, &asset, &id, loan.platform_fee);
    assert_eq!(client.collect_fees(&admin, &treasury), loan.platform_fee);
    assert_eq!(tokens.balance(&id), SETUP_VAULT_DEPOSIT);
    client.withdraw_collateral(&borrower, &asset, &SETUP_VAULT_DEPOSIT);
    assert_eq!(tokens.balance(&borrower), SETUP_VAULT_DEPOSIT);
    assert_eq!(client.get_total_collateral(&asset), 0);
}

#[test]
fn failed_deposit_rolls_back_aggregate_reserve() {
    let (env, id, _admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    assert!(client
        .try_deposit_collateral(&borrower, &asset, &1)
        .is_err());
    assert_eq!(client.get_total_collateral(&asset), SETUP_VAULT_DEPOSIT);
    assert_eq!(
        client
            .get_user_collateral_entries(&borrower)
            .get(0)
            .unwrap()
            .amount,
        SETUP_VAULT_DEPOSIT
    );
}

#[test]
fn migration_preserves_an_unlisted_non_borrowing_depositor() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    client.set_fee_token(&admin, &asset);
    let treasury = env.register(mock_treasury::MockTreasury, ());
    client.set_treasury(&admin, &treasury);
    assert_eq!(client.get_borrower_loan_count(&borrower), 0);
    legacy_layout(&env, &id, &asset, 100);
    assert!(client.try_collect_fees(&admin, &treasury).is_err());
    assert_eq!(client.migrate_fee_accounting(&admin, &1), 0);
    assert!(client.is_fee_accounting_ready());
    assert_eq!(client.get_uncollected_fees(), 0);
    assert_eq!(client.get_total_collateral(&asset), SETUP_VAULT_DEPOSIT);
    client.withdraw_collateral(&borrower, &asset, &SETUP_VAULT_DEPOSIT);
    assert_eq!(client.get_total_collateral(&asset), 0);
    assert_eq!(
        token::Client::new(&env, &asset).balance(&borrower),
        SETUP_VAULT_DEPOSIT
    );
}

#[test]
fn late_touched_legacy_asset_is_reserved_before_a_new_deposit() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    let different_fee_token = new_collateral_token(&env);
    client.set_fee_token(&admin, &different_fee_token);
    legacy_layout(&env, &id, &asset, 0);
    client.migrate_fee_accounting(&admin, &1);
    // Migration never saw this asset or its depositor. Lazy reservation must
    // include the old balance and must not count the incoming deposit twice.
    fund_vault(&env, &client, &borrower, &asset, 100);
    assert_eq!(
        client.get_total_collateral(&asset),
        SETUP_VAULT_DEPOSIT + 100
    );
    client.withdraw_collateral(&borrower, &asset, &(SETUP_VAULT_DEPOSIT + 100));
    assert_eq!(client.get_total_collateral(&asset), 0);
}

#[test]
fn migration_is_paginated_and_does_not_reaccrue_historical_interest() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    client.set_fee_token(&admin, &asset);
    let first = active_loan(&env, &client, &admin, &borrower, &asset);
    let second = active_loan(&env, &client, &admin, &borrower, &asset);
    let loan = client.get_loan(&first);
    let interest = loan.total_due - loan.amount;
    client.record_payment(&admin, &first, &(loan.amount + interest / 2));
    let historical = client.get_uncollected_fees();
    legacy_layout(&env, &id, &asset, loan.platform_fee * 2);
    env.as_contract(&id, || {
        env.storage()
            .persistent()
            .remove(&DataKey::LoanAccruedFee(first));
        env.storage()
            .persistent()
            .remove(&DataKey::LoanAccruedFee(second));
    });
    assert_eq!(client.migrate_fee_accounting(&admin, &1), 1);
    assert!(!client.is_fee_accounting_ready());
    assert!(client.try_record_payment(&admin, &first, &1).is_err());
    assert!(client.try_switch_rate_model(&borrower, &first).is_err());
    assert_eq!(client.get_loan(&first).rate_model, InterestRateModel::Fixed);
    assert!(client
        .try_create_loan_request(
            &borrower,
            &create_request_struct(
                &env,
                1_000_0000000,
                30,
                1000,
                100_000_0000000,
                &asset,
                100_000_0000000,
                InterestRateModel::Fixed,
            )
        )
        .is_err());
    assert_eq!(client.migrate_fee_accounting(&admin, &1), 2);
    assert!(client.is_fee_accounting_ready());
    assert_eq!(client.get_uncollected_fees(), 0);
    client.record_payment(&admin, &first, &(interest - interest / 2));
    assert_eq!(
        client.get_uncollected_fees(),
        loan.platform_fee - historical
    );
    assert_eq!(client.migrate_fee_accounting(&admin, &1), 2);
    assert_eq!(
        client.get_uncollected_fees(),
        loan.platform_fee - historical
    );
}

#[test]
fn migration_rejects_unauthorized_or_unbounded_batches() {
    let (env, id, admin, _borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    legacy_layout(&env, &id, &asset, 123);
    assert!(client
        .try_migrate_fee_accounting(&Address::generate(&env), &1)
        .is_err());
    assert!(client.try_migrate_fee_accounting(&admin, &0).is_err());
    assert!(client.try_migrate_fee_accounting(&admin, &51).is_err());
    assert_eq!(client.get_fee_migration_cursor(), 0);
    assert_eq!(client.get_uncollected_fees(), 123);
}

#[test]
fn getters_do_not_initialize_or_advance_migration() {
    let (env, id, _admin, _borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    legacy_layout(&env, &id, &asset, 456);
    assert_eq!(client.get_total_collateral(&asset), SETUP_VAULT_DEPOSIT);
    assert_eq!(client.get_uncollected_fees(), 456);
    assert!(!client.is_fee_accounting_ready());
    assert_eq!(client.get_fee_migration_cursor(), 0);
    env.as_contract(&id, || {
        assert!(!env
            .storage()
            .persistent()
            .has(&DataKey::TotalCollateral(asset.clone())));
        assert!(!env.storage().instance().has(&DataKey::FeeMigrationEnd));
        assert!(!env
            .storage()
            .instance()
            .has(&DataKey::LegacyCollateralReserve));
    });
}

#[test]
fn a_large_history_is_processed_only_up_to_the_page_limit() {
    let (env, id, admin, _borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    legacy_layout(&env, &id, &asset, 0);
    env.as_contract(&id, || {
        env.storage()
            .instance()
            .set(&DataKey::LoanCount, &1_000_000u32);
    });
    assert_eq!(client.migrate_fee_accounting(&admin, &2), 2);
    assert_eq!(client.get_fee_migration_cursor(), 2);
    assert!(!client.is_fee_accounting_ready());
}

#[test]
fn changing_a_legacy_fee_asset_reserves_only_its_preexisting_balance() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    legacy_layout(&env, &id, &asset, 0);
    client.migrate_fee_accounting(&admin, &1);
    let new_fee_asset = new_collateral_token(&env);
    mint_tokens(&env, &new_fee_asset, &id, 123);
    client.set_fee_token(&admin, &new_fee_asset);
    let treasury = env.register(mock_treasury::MockTreasury, ());
    client.set_treasury(&admin, &treasury);
    let loan_id = active_loan(&env, &client, &admin, &borrower, &asset);
    let loan = client.get_loan(&loan_id);
    client.record_payment(&admin, &loan_id, &loan.total_due);
    mint_tokens(&env, &new_fee_asset, &id, loan.platform_fee);
    assert_eq!(client.collect_fees(&admin, &treasury), loan.platform_fee);
    assert_eq!(client.get_total_collateral(&new_fee_asset), 123);
    assert_eq!(token::Client::new(&env, &new_fee_asset).balance(&id), 123);
}

#[test]
fn sweep_preserves_legacy_reserves_and_uncollected_fees_together() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    legacy_layout(&env, &id, &asset, 0);
    client.migrate_fee_accounting(&admin, &1);
    let fee_asset = new_collateral_token(&env);
    mint_tokens(&env, &fee_asset, &id, 123);
    client.set_fee_token(&admin, &fee_asset);
    let loan_id = active_loan(&env, &client, &admin, &borrower, &asset);
    let loan = client.get_loan(&loan_id);
    client.record_payment(&admin, &loan_id, &loan.total_due);
    mint_tokens(&env, &fee_asset, &id, loan.platform_fee + 100);
    let recipient = Address::generate(&env);

    // Only the newly funded excess is recoverable; neither reserve is spare liquidity.
    assert!(client
        .try_sweep_tokens(&admin, &fee_asset, &recipient, &101)
        .is_err());
    client.sweep_tokens(&admin, &fee_asset, &recipient, &100);
    assert_eq!(
        token::Client::new(&env, &fee_asset).balance(&id),
        123 + loan.platform_fee
    );
    assert_eq!(client.get_total_collateral(&fee_asset), 123);
    assert_eq!(client.get_uncollected_fees(), loan.platform_fee);
}

#[test]
fn sweep_cannot_release_an_unseen_legacy_asset() {
    let (env, id, admin, _borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    legacy_layout(&env, &id, &asset, 0);
    client.migrate_fee_accounting(&admin, &1);
    let unseen = new_collateral_token(&env);
    mint_tokens(&env, &unseen, &id, 123);
    let recipient = Address::generate(&env);
    assert!(client
        .try_sweep_tokens(&admin, &unseen, &recipient, &1)
        .is_err());
    assert_eq!(token::Client::new(&env, &unseen).balance(&id), 123);
    assert_eq!(client.get_total_collateral(&unseen), 123);
}

#[test]
fn floating_repricing_does_not_reprice_already_settled_interest_fees() {
    for rate in [500, 2000] {
        let (env, id, admin, borrower, asset) = setup();
        let client = LendingContractClient::new(&env, &id);
        let loan_id = create_and_activate_loan(
            &env,
            &client,
            &admin,
            &borrower,
            &asset,
            &InterestRateModel::Floating,
        );
        let loan = client.get_loan(&loan_id);
        let interest = loan.total_due - loan.amount;
        let paid_interest = interest / 4;
        client.record_payment(&admin, &loan_id, &(loan.amount + paid_interest));
        let earned = client.get_uncollected_fees();
        client.update_floating_rate(&admin, &loan_id, &rate);
        assert_eq!(client.get_uncollected_fees(), earned);
        // A subsequent tiny payment must not retroactively charge a new ratio on old payments.
        client.record_payment(&admin, &loan_id, &1);
        assert_eq!(
            client.get_uncollected_fees(),
            loan.platform_fee * (paid_interest + 1) / interest
        );
        let updated = client.get_loan(&loan_id);
        client.record_payment(&admin, &loan_id, &updated.remaining_due);
        let total_interest_paid = updated.total_due - updated.amount;
        assert_eq!(
            client.get_uncollected_fees(),
            loan.platform_fee * total_interest_paid.min(interest) / interest
        );
    }
}

#[test]
fn migration_pins_the_historical_fee_basis_before_repricing() {
    let (env, id, admin, borrower, asset) = setup();
    let client = LendingContractClient::new(&env, &id);
    let loan_id = create_and_activate_loan(
        &env,
        &client,
        &admin,
        &borrower,
        &asset,
        &InterestRateModel::Floating,
    );
    let loan = client.get_loan(&loan_id);
    let interest = loan.total_due - loan.amount;
    let paid_interest = interest / 4;
    client.record_payment(&admin, &loan_id, &(loan.amount + paid_interest));
    let historical_fee = client.get_uncollected_fees();
    legacy_layout(&env, &id, &asset, historical_fee);
    env.as_contract(&id, || {
        env.storage()
            .persistent()
            .remove(&DataKey::LoanFeeInterest(loan_id));
        env.storage()
            .persistent()
            .remove(&DataKey::LoanAccruedFee(loan_id));
    });
    client.migrate_fee_accounting(&admin, &1);
    client.update_floating_rate(&admin, &loan_id, &500);
    client.record_payment(&admin, &loan_id, &1);
    assert_eq!(
        client.get_uncollected_fees(),
        loan.platform_fee * (paid_interest + 1) / interest - historical_fee
    );
    env.as_contract(&id, || {
        assert_eq!(
            env.storage()
                .persistent()
                .get::<_, i128>(&DataKey::LoanFeeInterest(loan_id)),
            Some(interest)
        );
    });
}

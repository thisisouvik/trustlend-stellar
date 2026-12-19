CREATE INDEX "idx_ledger_transactions_ref" ON "ledger_transactions" USING btree ("ref_type","ref_id");--> statement-breakpoint
CREATE INDEX "idx_lending_pools_created_id" ON "lending_pools" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "idx_lending_pools_status_created_id" ON "lending_pools" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_lending_pools_available_id" ON "lending_pools" USING btree ("available_liquidity","id");--> statement-breakpoint
CREATE INDEX "idx_lending_pools_status_available_id" ON "lending_pools" USING btree ("status","available_liquidity","id");--> statement-breakpoint
CREATE INDEX "idx_loan_repayments_paid_id" ON "loan_repayments" USING btree ("paid_at","id");--> statement-breakpoint
CREATE INDEX "idx_loans_status_created_id" ON "loans" USING btree ("status","created_at","id");--> statement-breakpoint
CREATE INDEX "idx_loans_requested_id" ON "loans" USING btree ("requested_at","id");--> statement-breakpoint
CREATE INDEX "idx_loans_open_created_id" ON "loans" USING btree ("created_at","id") WHERE "loans"."status" in ('requested', 'approved') and "loans"."funded_amount" < "loans"."principal_amount";--> statement-breakpoint
CREATE INDEX "idx_pool_positions_lender_pool" ON "pool_positions" USING btree ("lender_id","pool_id");
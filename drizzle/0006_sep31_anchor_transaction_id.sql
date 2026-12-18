ALTER TABLE public.ledger_transactions ADD COLUMN "anchor_tx_id" text;
--> statement-breakpoint

-- Historical duplicate rows keep their metadata for audit. Prefer an already
-- confirmed credit so a retry cannot credit a leftover pending duplicate.
WITH ranked AS (
  SELECT id,
         metadata->>'anchorTxId' AS anchor_id,
         row_number() OVER (
           PARTITION BY metadata->>'anchorTxId'
           ORDER BY CASE status WHEN 'confirmed' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
                    created_at, id
         ) AS rank
  FROM public.ledger_transactions
  WHERE category = 'deposit'
    AND ref_type = 'pool_position'
    AND nullif(metadata->>'anchorTxId', '') IS NOT NULL
)
UPDATE public.ledger_transactions AS ledger
SET anchor_tx_id = ranked.anchor_id
FROM ranked
WHERE ledger.id = ranked.id AND ranked.rank = 1;
--> statement-breakpoint

CREATE UNIQUE INDEX "idx_ledger_transactions_anchor_tx_id"
  ON public.ledger_transactions ("anchor_tx_id");

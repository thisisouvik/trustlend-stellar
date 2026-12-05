# TrustLend Scaling, Security & Multi-Chain Upgrade Plan (`PLANNING.md`)

**Target Horizon:** 6 Months (Phase-by-Phase Monthly Execution)  
**Target Scale:** 1,000+ Concurrent Active Users with **Zero Mandatory Paid SaaS Dependencies** (100% Open-Source / Free-Tier Compatible Infrastructure)  
**Target Chains & Wallets:** Stellar (Soroban) · Ethereum & EVM L2s (Base / Arbitrum) via MetaMask & EIP-6963 · Solana via Phantom / Solflare  

---

## 1. Executive Summary & Architectural Principles

TrustLend currently operates as a Next.js 16 + Drizzle/Neon + Upstash/Vercel-Blob/Resend application backed by 17 Soroban smart contracts (`soroban-sdk = "22.0.4"`, Protocol 22) and a Stellar-only wallet & SIWS session layer.

To scale reliably to **1,000+ concurrent users**, eliminate vendor lock-in, adopt current **Stellar Protocol 30 ("Bell")** capabilities, fix remaining contract/API/UI gaps, and expand across **Ethereum/EVM** and **Solana**, every upgrade follows four engineering rules:

1. **Free & Open-Source First:** Every stateful infrastructure dependency (`PostgreSQL + PgBouncer`, `Valkey/Redis`, `MinIO/S3`, `SMTP/Nodemailer`, `BullMQ`, `Prometheus/Grafana/OpenTelemetry`) must run natively in open-source Docker containers or free community tiers—while preserving optional compatibility with Neon, Upstash, or Vercel when deployed there.
2. **Defense-in-Depth Before Scale:** Security, fee/collateral isolation, state archival (`extend_ttl`), CSP hardening, authentication of telemetry endpoints, and atomic DB migrations ship in **Month 1** before traffic or chain surface grows.
3. **Chain & Wallet Abstraction:** Frontend, auth sessions, indexing, and keeper services interact with chains through a typed `ChainAdapter` and `wallet_accounts` identity model rather than hardcoding Stellar `G...` assumptions or single-chain RPC calls.
4. **Measurable Monthly Exit Gates:** No phase advances until unit tests, static security audits (`clippy`, `cargo audit`, `Slither`, `eslint`, `tsc`), load tests (`k6` at 1,000+ VUs), and E2E suites pass.

---

## 2. Current Codebase Audit Baseline

Direct codebase inspection surfaced the following concrete gaps addressed in this plan:

| Domain | Observed Gap |
| :--- | :--- |
| **Smart Contracts (`contracts/`)** | `contracts/Cargo.toml` & `contracts/mocks/Cargo.toml` pin `soroban-sdk = "22.0.4"` (exposing `soroban-sdk-macros < 22.0.10` / `CVE-2026-26267` risk if lockfile regenerates). Zero contracts call `extend_ttl` (Soroban archival risk); `collect_fees` still checks pooled balance instead of unencumbered non-collateral balance (#457); only `lending` uses `ReentrancyLock`; build scripts target deprecated `wasm32-unknown-unknown` & `soroban` CLI; `zk_credit_verifier` uses Ed25519 attestation instead of native Protocol 25/26 BN254/Poseidon proofs. |
| **Security & APIs (`app/api/`, `next.config.ts`)** | `GET /api/metrics` is unauthenticated; `POST /api/admin/webhooks` validates `https://` without SSRF/private-IP resolution checks; `POST /api/webhooks/sep31` performs non-transactional HTTP queries with a TOCTOU `status !== "pending"` race and unindexed JSONB lookup; `next.config.ts` hardcodes testnet Stellar hosts in `connect-src` CSP (blocking mainnet RPC + EVM/Solana RPCs) and retains `'unsafe-eval'`; `app/actions/kyc-upload.ts` trusts client `file.type` and uses `Math.random()`. |
| **Database (`drizzle/`, `lib/db/`)** | Duplicate migration numbers (`0003_*`, `0004_*`) & incomplete `drizzle/meta/_journal.json`; missing indexes on `ledger_transactions(ref_type, ref_id)` and `pool_positions(lender_id, pool_id)`; unbounded `SELECT` in `app/dashboard/admin/loans/page.tsx` and offset-only/non-paginated marketplace/admin queries; hard coupling to `@neondatabase/serverless`. |
| **Infrastructure & Crons** | Hard coupling to Upstash REST (`lib/services/redis.ts`), Vercel Blob (`app/actions/kyc-upload.ts`), Resend (`lib/email/resend.ts`), and daily-only Vercel Crons (`vercel.json`); no `Dockerfile` or `docker-compose.yml` for self-hosted/OSS deployment. |
| **Frontend, UI & Wallets** | `lib/stellar/wallet.ts` / `wallet-providers.ts` still use `freighter` internal keys & `FreighterModule`; missing mobile responsive table-to-card layouts; React `set-state-in-effect` warnings & unused lint symbols; missing `loading.tsx` / error boundaries across borrower & admin sub-routes; no interactive search/filter/pagination on marketplace/admin views; single-chain Stellar session (`SessionClaims.wallet`) blocking MetaMask & Phantom. |

---

## 3. Free & Open-Source Infrastructure Blueprint (1,000+ Users)

| Layer | Legacy Coupled Service | Open-Source / Free Target | Scale & Reliability Strategy (1,000+ Users) |
| :--- | :--- | :--- | :--- |
| **Compute & Containers** | Vercel Serverless only | **Next.js Standalone (`Dockerfile`) + Docker Compose** (runs on free Oracle Cloud Ampere / Hetzner / Fly / Railway / single VPS) | Stateless horizontal Node 22 workers behind Caddy/Nginx TLS reverse proxy |
| **Relational DB** | Neon HTTP / WS only | **PostgreSQL 16 + PgBouncer** (standard `pg` driver via `DATABASE_DRIVER=pg\|neon`) | Connection pooling (transaction mode), composite/partial indexes, keyset pagination |
| **Cache & Rate Limit** | Upstash HTTP REST only | **Valkey 8 / Redis 7 (TCP)** (fallback to Upstash REST or in-memory dev) | Distributed sliding-window rate limits, analytics cache, keeper distributed locks (`SET NX PX`) |
| **Object Storage** | Vercel Blob only | **MinIO (Self-Hosted S3) / Cloudflare R2 Free Tier** | Signed private URLs, server-side encryption, magic-byte validation |
| **Email Delivery** | Resend API only | **SMTP via Nodemailer / Postfix / Mailpit** | Pluggable transport interface with Valkey-backed retry queue |
| **Background Jobs & Keepers** | Vercel Cron (1/day cap, 60s max) | **BullMQ + Valkey Worker Process** | 5s price oracle keeper, sub-minute liquidation & webhook workers, dead-letter queue |
| **Observability & Load Test** | Bare `/api/metrics` | **OpenTelemetry + Prometheus + Grafana + Alertmanager + k6** | Authenticated `/api/metrics`, prebuilt dashboards, 1,000+ VU synthetic stress testing |
| **Blockchain RPCs** | Single Horizon/Soroban URL | **Multi-Endpoint Free/Public RPC Failover Pool + Local Postgres Indexer** | Stellar RPC (no Horizon EOL paths), EVM community/Alchemy/Infura free tiers + Flashbots/Base, Solana public/Helius/Triton free tiers |

---

## 4. Phase-by-Phase Monthly Roadmap

### Month 1 — Security Hardening, Fee/Collateral Isolation & Database Integrity
**Theme:** Eliminate smart contract, API, CSP, KYC, and database migration defects before scaling load or adding chains.

- **Tracked Existing Issues:**
  - **#522:** Upgrade `soroban-sdk` to `v30.0.0` (Protocol 30), patch `CVE-2026-26267`, migrate build & CI to `wasm32v1-none` and `stellar-cli >= 30`.
- **Month 1 Deliverables:**
  - **#531:** Clean re-implementation of collateral-aware `collect_fees` & settled-interest fee accrual (`#457`) compatible with `__constructor`, pro-rata `settle_defaulted_loan`, and bounded cursor migration on `main`.
  - **#536:** State archival (`extend_ttl`) & `ReentrancyLock` standardization across all remaining 16 Soroban contracts.
  - **#532 / #533:** Authenticate `GET /api/metrics`, add SSRF IP/DNS validation to admin webhooks, and convert `POST /api/webhooks/sep31` to an atomic `getPooledDb().transaction()` state transition.
  - **#534 / #537 / #535:** Fix mainnet CSP rules in `next.config.ts`, remove `'unsafe-eval'`, harden KYC file upload validation (`crypto.randomUUID()`, magic-byte header verification), and reconcile `drizzle/` duplicate migration numbers (`0003_*`, `0004_*`) + `_journal.json`.
- **Month 1 Exit Gate:** Zero open critical/high security defects; `npm run db:migrate` runs idempotently on clean PostgreSQL 16; full Soroban + Vitest + Playwright CI green.

---

### Month 2 — 1,000+ User Open-Source Infrastructure & Database Scaling
**Theme:** Remove proprietary cloud lock-in and prepare database/cache/worker tiers for 1,000+ concurrent users at near-zero infrastructure cost.

- **Month 2 Deliverables:**
  - **#538 (Dockerized OSS Stack):** `Dockerfile` + `docker-compose.yml` orchestrating Next.js, Worker service, PostgreSQL 16, PgBouncer, Valkey, MinIO, Mailpit, Prometheus, and Grafana.
  - **#539 / #540 / #542 / #543 (Driver & Service Abstractions):** Dual `pg` / `neon` DB client (`lib/db/client.ts`), Valkey/Redis TCP adapter (`lib/services/redis.ts`, `lib/rate-limit.ts`, `lib/analytics-cache.ts`), S3/MinIO KYC adapter, and Nodemailer SMTP adapter.
  - **#541 (Database Performance):** Add composite indexes (`ledger_transactions(ref_type, ref_id)`, `pool_positions(lender_id, pool_id)`, indexed `anchorTxId`), eliminate unbounded scans (`app/dashboard/admin/loans/page.tsx`), and migrate `/api/pools` + marketplace + ledger queries to cursor pagination.
  - **#544 / #545 (Self-Hosted Workers & Observability):** BullMQ/Valkey worker process replacing daily Vercel Cron limits, plus Grafana dashboards and Prometheus alert rules.
- **Month 2 Exit Gate:** Full stack boots cleanly via `docker compose up`; DB query plans show zero sequential scans on core user paths; Prometheus + Grafana scrape authenticated metrics and worker health.

---

### Month 3 — UI/UX Polish, Accessibility, Protocol SDK & Wallet Cleanup
**Theme:** Deliver a responsive, accessible, fast UI with clean Varial wallet UX and Protocol 30 TypeScript SDK alignment.

- **Tracked Existing Issues:**
  - **#523:** Upgrade `@stellar/stellar-sdk` to `v17.4.0` (`Uint8Array` XDR, Core-aligned sorting, `W...` muxed contracts).
  - **#525:** Align `@types/node` to Node 22, apply safe npm updates, audit `overrides`.
  - **#526:** Migrate remaining Horizon REST calls (`getLedgerTimeSecs`, `deploy-testnet`, `platform-wallet`) to Stellar RPC.
- **Month 3 Deliverables:**
  - **#546:** Remove legacy `freighter` identifiers & `@stellar/freighter-api`, finalize native Varial connector + `@creit.tech/stellar-wallets-kit` v3 upgrade.
  - **#547:** Server-backed search, multi-filter, and pagination UI across Loan Marketplace, Lending Pools, and Admin tables.
  - **#548 / #549:** Responsive mobile card views for all `workspace-table` components, WCAG keyboard navigation, ARIA live regions, and clean ESLint resolution of React hook cascading renders / unused refs.
  - **#550 / #551 / #552:** Missing `loading.tsx` skeletons, error fallbacks, upgraded `SimulationPreview` / `HealthFactorGauge` finality UX, and the **Unified Chain & Wallet Switcher UI** shell.
- **Month 3 Exit Gate:** Zero ESLint warnings on touched components, mobile Lighthouse Accessibility >= 95, all dashboard routes have loading/error/empty states.

---

### Month 4 — Multi-Chain Identity, MetaMask (EVM), Phantom (Solana) & ChainAdapter
**Theme:** Generalize auth, wallet connectors, oracle feeds, and backend services so Stellar, EVM, and Solana operate as first-class peers.

- **Tracked Existing Issues:**
  - **#524:** Native on-chain BN254 & Poseidon ZK credit proof verification on `ZkCreditVerifierContract` (Protocol 25/26).
- **Month 4 Deliverables:**
  - **#553 (Multi-Chain Auth & Schema):** Add `wallet_accounts` table linking multiple chains (`stellar`, `evm`, `solana`) to a single `users.id`, plus unified session claims & wallet-linking verification.
  - **#554 (MetaMask & EVM Wallets):** Integrate EIP-6963 browser discovery (MetaMask, Rabby, Coinbase Wallet), `wagmi` v2 + `viem`, Reown AppKit, and `SIWE` (`EIP-4361`) challenge/verify endpoints.
  - **#555 (Phantom / Solflare on Solana):** Integrate Solana Wallet Standard (`@solana/wallet-adapter-react`) and Ed25519 `Sign-In With Solana` challenge/verify endpoints.
  - **#556 / #557 (`ChainAdapter` Abstraction & Multi-Chain Oracle):** Refactor `lib/loans/onchain.ts`, `lib/pools/onchain.ts`, and `verify-payment.ts` behind a unified `ChainAdapter`; expand `scripts/price-oracle-keeper.ts` using **Pyth Hermes** (free OSS), Binance, CoinGecko, and DEX liquidity sources for `XLM`, `USDC`, `ETH`, `WBTC`, and `SOL`.
- **Month 4 Exit Gate:** Users can authenticate and sign/link wallets seamlessly across Varial (Stellar), MetaMask (EVM), and Phantom (Solana) in one unified account.

---

### Month 5 — Ethereum / EVM L2 Smart Contracts, Indexing & RPC Failover
**Theme:** Launch audited EVM lending pools, flash loans, and multisig governance on Arbitrum / Base / Ethereum Sepolia.

- **Month 5 Deliverables:**
  - **#558 (Solidity Protocol Suite `contracts-evm/`):** Foundry workspace implementing ERC-4626 lending vaults, reentrancy-protected flash loans (`ReentrancyGuard`), pro-rata default settlement, `Permit2` / `EIP-2612` gasless approvals, and Chainlink + Pyth oracle consumption.
  - **#559 (EVM Security & CI):** Foundry unit/fuzz/invariant suites (`forge invariant`) + Slither static analysis workflow (`.github/workflows/evm-security.yml`).
  - **#560 / #561 (EVM Client, Event Indexer & RPC Failover):** `viem` contract bindings in `lib/evm/`, cursor-based event indexing into Postgres `chain_events` (scoped by `chain_id`), and community multi-RPC circuit-breaker failover.
- **Month 5 Exit Gate:** Foundry invariants + Slither pass with zero high/medium findings; end-to-end borrow/fund/repay/liquidate flow verified on EVM testnet (Base Sepolia / Arbitrum Sepolia).

---

### Month 6 — Solana Smart Contracts, Cross-Chain Liquidity Bridge & 1,000+ VU Load Certification
**Theme:** Launch Solana Anchor lending programs, connect Stellar <-> EVM <-> Solana via open-source cross-chain messaging, and certify production readiness at 1,000+ concurrent users.

- **Month 6 Deliverables:**
  - **#562 (Solana Anchor Suite `contracts-solana/`):** Rust/Anchor lending pool, PDA-isolated collateral vaults, SPL Token-2022 compatibility, Pyth pull-oracle verification, and LiteSVM/Bankrun tests.
  - **#563 (Solana Client Adapter `lib/solana/`):** Versioned transactions, compute-unit/priority-fee estimation, simulation previews, and multi-RPC health fallback.
  - **#564 (Cross-Chain Messaging & Liquidity Bridge):** Wormhole / Hyperlane open-source canonical cross-chain debt & collateral messaging (`Lock Collateral on Chain A -> Mint/Borrow on Chain B`), bounded by per-epoch bridge caps, VAA/proof replay protection, and synchronized emergency pause.
  - **#565 (1,000+ User Load & Chaos Certification):** Open-source `k6` benchmark suite proving >= 1,000 concurrent virtual users against the Docker Compose stack (p95 read < 200ms, p95 write < 500ms, 0% DB connection exhaustion), multi-wallet Playwright E2E matrix, and full disaster-recovery restore drill.
- **Month 6 Exit Gate:** Cross-chain borrow/repay flow verified across Stellar Testnet, Base Sepolia, and Solana Devnet; `k6` 1,000+ VU soak test passes SLOs on open-source self-hosted stack.

---

## 5. Verification & Release Governance Matrix

| Check | Scope | Cadence |
| :--- | :--- | :--- |
| `cargo test` + `clippy -D warnings` + `cargo audit` | Soroban & Solana Rust workspaces | Every PR & push to `main` |
| `forge test` (unit + fuzz + invariant) + `slither` | EVM Solidity contracts | Every EVM contract PR & push |
| `npx tsc --noEmit` + `npm run lint` + `vitest` + `next build` | Next.js App, APIs, Adapters, Keepers | Every PR & push to `main` |
| `playwright test` | Multi-wallet & dashboard E2E flows | Every PR & release candidate |
| `k6 run load/1000vu.js` | API + Postgres/PgBouncer + Valkey OSS stack | Monthly phase gate |
| Nightly encrypted `pg_dump` + restore drill | Disaster Recovery (`scripts/backup.sh`) | Nightly CI + monthly restore test |

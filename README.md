<p align="center">
  <img src="public/logo.png" alt="TrustLend logo" width="120" />
</p>

<h1 align="center">TrustLend</h1>

<p align="center">
  Open-source lending on Stellar Testnet.<br />
  Request a loan, compare terms and follow repayments from either side.
</p>

<p align="center">
  <a href="https://github.com/thisisouvik/trustlend-stellar/actions/workflows/ci.yml"><img src="https://github.com/thisisouvik/trustlend-stellar/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000?logo=next.js" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/Soroban-Rust-orange?logo=rust" alt="Soroban / Rust" />
  <img src="https://img.shields.io/badge/Neon-Postgres-00E599?logo=postgresql&logoColor=white" alt="Neon Postgres" />
  <img src="https://img.shields.io/badge/Stellar-Testnet-08B5E5" alt="Stellar Testnet" />
</p>

<p align="center">
  <a href="https://trustlendborrow.vercel.app/"><strong>Live demo</strong></a> ·
  <a href="https://youtu.be/2QJWSeHp-AU"><strong>Promo video</strong></a> ·
  <a href="https://youtu.be/V-SQxunQLow">Extended walkthrough</a> ·
  <a href="docs/getting-started.md">Getting started</a> ·
  <a href="docs/roadmap.md">Roadmap</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="docs/media/trustlend.mp4"><img src="docs/screenshots/landing-dark.png" alt="Watch the TrustLend product tour, 60 seconds" width="100%" /></a>
</p>

---

## What is TrustLend?

TrustLend is an open-source lending app on **Stellar Testnet**. Borrowers can see how repayment history contributes to their trust score and available credit. Lenders can review individual requests or explore a lending pool.

[**Watch the product promotional video**](https://youtu.be/2QJWSeHp-AU) · [**60-second product tour**](docs/media/trustlend.mp4) · [Extended walkthrough](https://youtu.be/V-SQxunQLow) · [Video transcript](docs/media/trustlend.md) · [How the film was made](film/NOTE.md)

The tour follows Maya’s request for **500 XLM over 60 days**. The screens use fictional accounts and illustrative balances. Use test assets to explore the demo. Projected returns are estimates, and loan eligibility and collateral requirements depend on the product and its configuration.

### Borrow with a Stellar wallet

Choose Borrower, sign a wallet challenge, and complete the verification steps. The overview shows your credit limit, active loans and repayment history. Review the amount, duration, rate model and collateral before signing a request. On the repayment screen, choose a partial payment or repay in full.

[![Select Borrower or Lender and sign in with Stellar](docs/screenshots/auth.png)](docs/screenshots/auth.png)

[![Borrower overview with trust score, available credit, verification and health factor](docs/screenshots/borrower-dashboard-light.png)](docs/screenshots/borrower-dashboard-light.png)

### Compare requests and track lending

Open the marketplace to compare a borrower’s trust score, requested amount, funding progress, APR and duration. You can also model a pool deposit by adjusting the amount, lock-up and target borrower tier. The portfolio separates interest already earned from projected returns.

[![Loan marketplace showing the example 500 XLM request, funding progress and terms](docs/screenshots/marketplace.png)](docs/screenshots/marketplace.png)

[![Lender portfolio with deployed capital, earned interest and a historical yield chart](docs/screenshots/lender-portfolio-dark.png)](docs/screenshots/lender-portfolio-dark.png)

### Review activity and manage risk

Authorized admins can review identity submissions, monitor loans and pools, investigate risk flags, and manage rates. The treasury view supports multisignature proposals for sensitive actions.

[![Admin overview with users, active loans, risk and transaction activity](docs/screenshots/admin.png)](docs/screenshots/admin.png)

### Features for builders

| Capability | How it works |
| --- | --- |
| Wallet sign-in | The app verifies a Stellar challenge and issues a signed, HttpOnly session cookie. |
| Reputation | Repayments and Trust Tasks contribute to the borrower’s history. The dashboard shows the score alongside available credit. |
| Loan lifecycle | Soroban contracts support loan requests, funding, repayment, escrow release and default handling. |
| Lending tools | Compare direct requests, estimate pool earnings, inspect positions and export transaction data. |
| Governance | Multisignature approvals protect privileged operations. The contract workspace includes governance, treasury and insurance logic. |
| Dashboard navigation | Role-specific menus, page search and loading screens keep the selected destination visible while data loads. Light and dark themes include reduced-motion support. |

Next.js and PostgreSQL serve the dashboards, verification workflows and notifications. For Soroban calls, the app uses Stellar RPC to look up accounts, simulate contract calls, submit signed transactions and check finality.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client
        WA["Web app<br/>Next.js 16 · React 19"]
        WL["Stellar wallet<br/>Varial · xBull · Albedo · WalletConnect"]
    end

    subgraph Backend["Backend (Next.js)"]
        API["API routes & server actions"]
        DB[("Neon Postgres<br/>Drizzle ORM")]
        INV["Soroban client<br/>lib/stellar"]
    end

    subgraph Automation["Automation"]
        CRON["Vercel cron (daily)<br/>payment-due · defaults · scoring · liquidation · oracle"]
        KEEP["GitHub Actions keepers (5 min)"]
    end

    subgraph Chain["Stellar Soroban (testnet)"]
        LP["Lending"]
        RP["Borrower reputation"]
        ES["Escrow"]
        DM["Default management"]
        PL["Pooled lending"]
        MS["Multisig admin"]
        GV["Governance"]
    end

    WL --> WA --> API
    API --> DB
    API --> INV --> Chain
    CRON --> API
    KEEP --> API
    LP <--> RP
    LP <--> ES
    LP --> DM
    DM --> MS
    LP <--> GV
```

**Core loan flow**

1. **Onboard** — the user signs a SEP-10 challenge with their wallet, completes KYC, and a reputation profile is initialised.
2. **Request** — the borrower submits a loan request; the backend reads `calculate_max_loan` / `calculate_interest_rate` from the reputation contract, and the lending contract re-reads the borrower's credit limit and tier from it on-chain.
3. **Fund** — a lender funds the request; funds are locked via the escrow contract.
4. **Activate** — the lender's payment is verified on Horizon, the lender approves the loan on-chain and the server activates it.
5. **Repay** — the repayment is verified on Horizon and recorded on the contract; on-time payments add reputation events, late ones flow into default management.

See [docs/](docs/) for detailed design notes on each subsystem.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, GSAP, Framer Motion |
| Backend | Next.js route handlers & server actions, PostgreSQL or Neon Serverless with Drizzle ORM, Vercel Blob (KYC documents) |
| Auth | Sign-In with Stellar (SEP-10) → signed HttpOnly session cookie (`jose`) |
| Blockchain | Stellar testnet, Soroban RPC, Horizon; `@stellar/stellar-sdk`, `@creit.tech/stellar-wallets-kit` |
| Smart contracts | Rust / Soroban SDK, Cargo workspace in [`contracts/`](contracts/) |
| Infra | Vercel (app + daily cron), GitHub Actions (CI, keepers, backups), Upstash Redis (rate limits, optional), Resend (email, optional) |

---

## Quick start

To run the application and its supporting services on a single host, see the
[Docker Compose self-hosting guide](docs/self-hosting.md).

```bash
git clone https://github.com/thisisouvik/trustlend-stellar.git
cd trustlend-stellar
npm install
cp .env.example .env.local   # fill in DATABASE_URL, SESSION_SECRET, SIWS_SERVER_SECRET
npm run db:migrate           # export a direct DATABASE_URL in your shell first
npm run dev                  # http://localhost:3000
```

The app detects Neon hosts and uses `pg` for other PostgreSQL URLs. See
[database connections](docs/self-hosting.md#database-connections) to override
the driver, tune PgBouncer or add a read replica. Without `DATABASE_URL` the
app still boots and renders empty states, which is enough to explore the UI.

The full walkthrough — Rust/Soroban toolchain, building and deploying contracts, running every test suite — is in **[docs/getting-started.md](docs/getting-started.md)**.

### Useful scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run build` | Loopback-only Next.js dev server / production build |
| `npm run dev:lan` | Explicitly expose the dev server to the local network for device testing |
| `npm test` · `npm run test:coverage` | Vitest unit tests (660+) |
| `npm run test:e2e` | Playwright end-to-end tests |
| `npm run lint` · `npx tsc --noEmit` | ESLint / type check |
| `npm run db:generate` · `npm run db:migrate` · `npm run db:studio` | Drizzle migrations & browser UI |
| `npm run deploy:testnet` (`:dry`) | Build, deploy and wire every contract to Stellar testnet, writing IDs to `.env.local` |
| `npm run verify:onchain` | Walk the full loan lifecycle against the deployed testnet contracts |
| `cd contracts && cargo test` | Soroban contract tests |

---

## Smart contracts

All contracts live in the [`contracts/`](contracts/) Cargo workspace and are tested, linted (`clippy -D warnings`) and built to WASM in CI.

| Contract | Purpose | Frontend wiring |
|---|---|---|
| `lending` | Loan lifecycle, repayments, flash loans, fees | full lifecycle: request (borrower) → approve (lender) → activate / record_payment (server) |
| `borrower_reputation` | Trust score, tiers, credit limits, freeze | ✅ |
| `escrow` | Hold funds with a revocation window before disbursement | ✅ |
| `default_management` | Mark defaults, insurance pool, payout phases | ✅ |
| `pooled_lending` | Pool deposits auto-matched to borrower requests | pool ids + totals mirrored on every deposit/withdrawal |
| `multisig_admin` | N-of-M approval for privileged actions | ✅ |
| `governance` | Proposals and voting on protocol parameters | ✅ |
| `tlend_token` · `tlend_vesting` · `tlend_airdrop` | Protocol token, vesting schedules, Merkle airdrop | ✅ |
| `referral_rewards` | Pays referral bonuses on first funded loan | linked to `lending` at deploy; typed client |
| `borrower_loyalty` | Loyalty rewards for repeat borrowers | linked to `lending` at deploy; typed client |
| `treasury` | Fee collection and distribution | deployed + typed client |
| `auto_compound_vault` | Auto-compounding yield vault | deployed + typed client |
| `liquidation_auction` | Dutch auction for liquidated collateral | deployed + typed client |
| `usdc_lending_pool` | USDC-denominated pool | deployed + typed client (needs `USDC_TOKEN_ADDRESS`) |
| `zk_credit_verifier` | ZK proof verification for off-chain credit data | deployed + typed client |

Every client-submitted transaction hash is verified against Horizon / Soroban RPC before it is credited, and loans are recorded on the `LendingContract` end to end — see [docs/onchain-lifecycle.md](docs/onchain-lifecycle.md). The last six crates have typed clients in [`lib/contracts/`](lib/contracts/) but no dashboard screens yet; see the [roadmap](docs/roadmap.md).

`npm run deploy:testnet` records the deployed contract IDs locally in `contracts/.deployments/<network>.json` and writes the matching `NEXT_PUBLIC_*_CONTRACT_ID` keys (listed in [`.env.example`](.env.example)) into `.env.local`.

---

## Documentation

| Topic | Document |
|---|---|
| Local setup, toolchain, tests | [docs/getting-started.md](docs/getting-started.md) |
| Authentication (SEP-10) | [docs/auth-siws.md](docs/auth-siws.md) |
| On-chain loan lifecycle & payment verification | [docs/onchain-lifecycle.md](docs/onchain-lifecycle.md) |
| Public API | [docs/api.md](docs/api.md) |
| Rate limiting | [docs/rate-limiting.md](docs/rate-limiting.md) |
| Payment-due notifications & email | [docs/payment-due-scheduler.md](docs/payment-due-scheduler.md) |
| Default management automation | [docs/default-automation.md](docs/default-automation.md) |
| Liquidation keeper | [docs/liquidation-keeper.md](docs/liquidation-keeper.md) |
| Collateral price feeds | [docs/oracle-price-feeds.md](docs/oracle-price-feeds.md) |
| APR / yield formulas | [docs/apr-formulas.md](docs/apr-formulas.md) |
| Fiat on/off ramp (SEP-24) | [docs/sep24-fiat-ramp.md](docs/sep24-fiat-ramp.md) |
| Referral program & one-time attribution guarantees | [docs/referral-program.md](docs/referral-program.md) |
| Backups & disaster recovery | [docs/disaster-recovery.md](docs/disaster-recovery.md) |
| Formal verification | [docs/formal-verification.md](docs/formal-verification.md) |
| Contract design notes | [docs/contracts/](docs/contracts/) — flash loans, governance, multisig, credit oracle |

---

## Contributing

Contributions are welcome — bug reports, docs, tests, contracts or UI. Please read [CONTRIBUTING.md](CONTRIBUTING.md) for the branch and commit conventions (Conventional Commits are enforced by a commit hook) and the [Code of Conduct](CODE_OF_CONDUCT.md).

Good first stops: the [roadmap](docs/roadmap.md), open issues labelled `good first issue`, and the "contract only" crates above that still need frontend wiring.

## Security

Please do **not** open public issues for vulnerabilities. Follow the coordinated disclosure process in [SECURITY.md](SECURITY.md). Note that TrustLend is a completely free open-source project with **no** paid bug bounties or financial rewards; verified disclosures receive safe harbor and public attribution.

## Sponsoring & Funding

TrustLend is completely free and open source. If you or your organization would like to support ongoing development, security hardening, and open-source infrastructure, voluntary sponsorships and grants are welcome:

- **Drips / On-chain Funding:** [`FUNDING.json`](FUNDING.json) (`0x579Be22e7F1AaA2f1697F72ee89AcF7f655DfEC7`)
- **Maintainer Contact:** `souvikmandals10@gmail.com`

## License

[MIT](LICENSE) © TrustLend contributors

<p align="center">
  <a href="https://github.com/thisisouvik/trustlend-stellar/graphs/contributors">
    <img src="https://contrib.rocks/image?repo=thisisouvik/trustlend-stellar" alt="Contributors" />
  </a>
</p>

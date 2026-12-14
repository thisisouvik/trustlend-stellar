import type {
  AboutContent,
  FaqItem,
  FooterLink,
  HowItWorksStep,
  TrustBadge,
  HighlightContent,
  HeroContent,
  MetricItem,
  NavItem,
  P2PStep,
  ReasonItem,
  StepItem,
} from "@/types/landing";

/** Canonical repository, used for every security/source link below. */
const REPO_URL = "https://github.com/thisisouvik/trustlend-stellar";

export const navItems: NavItem[] = [
  { label: "How it works", href: "#how-it-works" },
  { label: "Security", href: "#security" },
  { label: "FAQ", href: "#faq" },
  { label: "Borrowing guide", href: "/docs/borrowing" },
];

export const heroContent: HeroContent = {
  eyebrow: "Built on Stellar",
  titleMain: "Credit built on",
  titleAccent: "reputation.",
  description:
    "Borrow based on your repayment history or fund loans directly. TrustLend connects borrowers and lenders on Stellar.",
};

export const metrics: MetricItem[] = [
  { value: "$110B+", label: "Potential lending volume" },
  { value: "15M+", label: "Emerging market freelancers" },
  { value: "98.5%", label: "Target repayment success" },
  { value: "<2 Min", label: "Wallet sign-in, no passwords" },
];

export const highlightContent: HighlightContent = {
  title: "Anytime, Anywhere",
  description:
    "TrustLend helps users build reputation from real behavior and unlock fair capital without paperwork-heavy approval cycles.",
  callout:
    "No paid tasks. No synthetic score farming. Just real financial trust that compounds with every healthy action.",
};

export const processSteps: StepItem[] = [
  {
    step: "01",
    title: "Choose a role + sign in",
    description:
      "Pick Borrower or Lender and sign in by signing a challenge with your Stellar wallet.",
  },
  {
    step: "02",
    title: "Connect your trust profile",
    description:
      "Your profile starts with a baseline trust score and tracks all meaningful activity.",
  },
  {
    step: "03",
    title: "Build reputation from behavior",
    description:
      "Score grows through repayment consistency, lending participation, and transaction discipline.",
  },
  {
    step: "04",
    title: "Access fair micro-loans",
    description:
      "Borrowers unlock faster approvals while lenders allocate to transparent diversified pools.",
  },
  {
    step: "05",
    title: "Scale with compounding trust",
    description:
      "Each healthy cycle expands credit access, confidence, and long-term economic mobility.",
  },
];

export const reasons: ReasonItem[] = [
  { title: "User-friendly credit access" },
  { title: "24/7 transparent score updates" },
  { title: "No collateral-first bias" },
  { title: "Fast global transaction rails" },
  { title: "Behavior-based risk controls" },
];

export const aboutContent: AboutContent = {
  title: "Conduct P2P transactions in just 3 steps",
  description:
    "A clear flow gives both sides confidence: borrowers request with trust context, lenders confirm with transparent signals, and payouts settle quickly.",
};

export const p2pSteps: P2PStep[] = [
  {
    step: "1",
    title: "Place request with trust profile",
    description:
      "Borrowers submit amount and purpose, and lenders instantly view behavior-based reputation data.",
  },
  {
    step: "2",
    title: "Confirm terms and repayment plan",
    description:
      "Both sides lock terms clearly with expected duration and transparent repayment checkpoints.",
  },
  {
    step: "3",
    title: "Unlock capital and track lifecycle",
    description:
      "Funds are released and every repayment milestone updates trust signals for future access.",
  },
];

export const faqItems: FaqItem[] = [
  {
    question: "What is TrustLend?",
    answer:
      "TrustLend connects borrowers with lenders on Stellar. Borrowers can review loan terms and track their repayment history. Lenders can fund requests or contribute to pools.",
  },
  {
    question: "Do I need to create an account with email and password?",
    answer:
      "No. TrustLend uses Sign-In with Stellar (SEP-10): you prove ownership of a wallet by signing a challenge, and that wallet is your account. Varial, xBull, Albedo and WalletConnect mobile wallets are supported.",
  },
  {
    question: "How is reputation calculated?",
    answer:
      "The score primarily reflects repayment history, lending activity, transaction consistency, and verified external financial signals.",
  },
  {
    question: "Do loans require collateral?",
    answer:
      "Some loans require collateral. Review the terms and the borrowing guide before signing to understand when collateral may be liquidated.",
  },
  {
    question: "Can lenders monitor risk transparently?",
    answer:
      "Yes. Lenders can inspect borrower trust signals, repayment progression, and pool-level outcomes with transparent data visibility.",
  },
];

export const footerLinks: FooterLink[] = navItems;

export const howItWorksSteps: HowItWorksStep[] = [
  {
    id: "connect",
    caption: "Connect",
    title: "Sign in with your Stellar wallet",
    description:
      "Choose Borrower and approve the sign-in message in your wallet. You keep control of your keys.",
    visual: "wallet",
  },
  {
    id: "reputation",
    caption: "Build trust",
    title: "Earn an on-chain reputation score",
    description:
      "Check your starting score in the dashboard. The open-source reputation contract tracks activity such as repayments.",
    visual: "reputation",
  },
  {
    id: "funding",
    caption: "Get funded",
    title: "Borrow from a transparent pool",
    description:
      "Review the amount, rate, repayment date and any collateral requirements before signing your loan request.",
    visual: "funding",
  },
  {
    id: "repayment",
    caption: "Grow",
    title: "Repay and build your history",
    description:
      "Track the balance in your dashboard and approve repayments in your wallet. On-time repayments can help build your reputation.",
    visual: "repayment",
  },
];

/**
 * Trust signals shown on the landing page.
 *
 * Each entry links to something a visitor can open and verify themselves. Do
 * not add a badge for a third-party audit or certification the project has not
 * actually undergone — an unverifiable claim here is worse than no badge.
 */
export const trustBadges: TrustBadge[] = [
  {
    label: "Security policy & disclosure",
    detail: "Coordinated disclosure process with a 48-hour response SLA.",
    href: `${REPO_URL}/blob/main/SECURITY.md`,
    icon: "shield",
    external: true,
  },
  {
    label: "Formally verified contracts",
    detail: "Core accounting invariants proved with Kani and property tests in CI.",
    href: `${REPO_URL}/blob/main/docs/formal-verification.md`,
    icon: "verified",
    external: true,
  },
  {
    label: "Automated security audits",
    detail: "Every commit runs cargo-audit and Clippy against the Soroban contracts.",
    href: `${REPO_URL}/blob/main/.github/workflows/contract-security.yml`,
    icon: "openSource",
    external: true,
  },
  {
    label: "Non-custodial on Stellar",
    detail: "Open-source Soroban contracts you can read and verify on-chain.",
    href: `${REPO_URL}/tree/main/contracts`,
    icon: "chain",
    external: true,
  },
];

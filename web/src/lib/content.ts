/**
 * All marketing copy and static product facts in one place.
 * Source of truth: SkepticProject.txt (spec) + DESIGN-BRIEF.md.
 *
 * Status rule: nothing is "live" until it actually works with real data.
 * Flip a tool's `status` to "live" only after it ships.
 */
import type { Status } from "@/components/StatusBadge";

export const TOKEN = {
  symbol: "SKPT",
  chain: "Solana",
  totalSupply: 1_000_000_000,
  /** Set to the real mint address at launch. null = not published yet. */
  contractAddress: null as string | null,
};

export const NAV_LINKS = [
  { href: "/docs", label: "Docs" },
  { href: "/tools", label: "Tools" },
  { href: "/access", label: "Access" },
  { href: "/tokenomics", label: "Tokenomics" },
  { href: "/roadmap", label: "Roadmap" },
  { href: "/faq", label: "FAQ" },
];

export const LEGAL_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
];

export type Tool = {
  id: string;
  num: string;
  /** What this tool investigates, in the 'every token is a case' story. */
  evidence: string;
  question: string;
  name: string;
  short: string;
  tagline: string;
  description: string;
  features: string[];
  status: Status;
  statusLabel: string;
};

/** Ordered as the four kinds of evidence in a case. */
export const TOOLS: Tool[] = [
  {
    id: "investigate",
    num: "01",
    evidence: "The contract",
    question: "What can this token do to its holders?",
    name: "Investigate",
    short: "Paste a contract address. Get the evidence behind every finding.",
    tagline: "Paste a contract address. Get the evidence.",
    description:
      "A structured report on token identity, permissions, liquidity and holder distribution, classified into four evidence-backed risk levels. Every finding links to the transaction, account or holder list it came from.",
    features: [
      "Mint & freeze authority",
      "Liquidity information",
      "Top-holder concentration",
      "Basic deployer information",
      "AI-assisted summary",
    ],
    status: "live",
    statusLabel: "Live",
  },
  {
    id: "proof-of-utility",
    num: "02",
    evidence: "The product",
    question: "Does the product actually work?",
    name: "Proof of Utility",
    short: "We open the product and test it. Then we show you what happened.",
    tagline: "Stop buying promises. Start verifying products.",
    description:
      "Automated, sandboxed tests open a project's public app, perform a safe interaction and record what actually happened, with a timestamp, screenshot and stated limitations.",
    features: [
      "Website & app detection",
      "Basic live product test",
      "GitHub activity",
      "On-chain program activity",
    ],
    status: "live",
    statusLabel: "Live",
  },
  {
    id: "dev-dna",
    num: "03",
    evidence: "The people",
    question: "Who's behind it, and who's holding it?",
    name: "Dev DNA & Shadow Holders",
    short: "A new token doesn't always mean a new developer.",
    tagline: "Know who's building. Look past the holder list.",
    description:
      "Trace the deployer's previous launches and funding sources. Shadow Holders looks past the holder count to large wallets and shared funding indicators, always labeled as potential, never confirmed.",
    features: [
      "Previous deployments",
      "Funding relationships",
      "Large wallet identification",
      "Shared funding indicators",
    ],
    status: "basic",
    statusLabel: "Live · basic version",
  },
  {
    id: "discover",
    num: "04",
    evidence: "The leads",
    question: "Which new project is worth a closer look?",
    name: "Discover",
    short: "New Solana tokens, filtered for the ones that show a real product.",
    tagline: "Find builders before the hype.",
    description:
      "A live feed of new Solana tokens, with a dedicated Utility Discovery lane for projects that show observable product evidence. Listing does not imply endorsement.",
    features: [
      "Recently detected tokens",
      "Risk indicators",
      "Utility evidence filter",
      "One-click investigate",
    ],
    status: "live",
    statusLabel: "Live",
  },
];

export const VERIFICATION_CLASSES = [
  {
    label: "FUNCTIONAL EVIDENCE FOUND",
    color: "var(--v-functional)",
    text: "A supported function was successfully tested.",
  },
  {
    label: "PARTIAL EVIDENCE",
    color: "var(--v-partial)",
    text: "Some claims are supported; others remain unverified.",
  },
  {
    label: "UNVERIFIED",
    color: "var(--v-unverified)",
    text: "Available evidence is insufficient.",
  },
  {
    label: "CONTRADICTORY EVIDENCE",
    color: "var(--v-contradictory)",
    text: "Observed results conflict with a specific claim.",
  },
  {
    label: "INCONCLUSIVE",
    color: "var(--v-inconclusive)",
    text: "Testing was prevented by technical or access limits.",
  },
];

export const RISK_LEVELS = [
  { label: "LOW DETECTED RISK", color: "var(--risk-low)" },
  { label: "MODERATE DETECTED RISK", color: "var(--risk-moderate)" },
  { label: "ELEVATED DETECTED RISK", color: "var(--risk-elevated)" },
  { label: "HIGH DETECTED RISK", color: "var(--risk-high)" },
];

export const TIERS = [
  { name: "FREE", required: 0, share: null, scans: "3/day", checks: "1/mo", watchlist: 5, discount: 0 },
  { name: "SCOUT", required: 100_000, share: "0.01%", scans: "10/day", checks: "3/mo", watchlist: 20, discount: 5 },
  { name: "ANALYST", required: 500_000, share: "0.05%", scans: "25/day", checks: "8/mo", watchlist: 50, discount: 10 },
  { name: "INVESTIGATOR", required: 2_000_000, share: "0.20%", scans: "50/day", checks: "20/mo", watchlist: 150, discount: 20 },
];

export const CREDIT_PACKAGES = [
  { name: "Starter", usd: 5, sc: 500 },
  { name: "Trader", usd: 10, sc: 1_100 },
  { name: "Researcher", usd: 25, sc: 3_000 },
  { name: "Pro", usd: 50, sc: 6_500 },
];

export const CREDIT_PRICES = [
  { name: "Basic Investigation", sc: 0, note: "Free within daily allowance" },
  { name: "Advanced Investigation", sc: 50 },
  { name: "Detailed Dev DNA", sc: 75 },
  { name: "Expanded Holder Analysis", sc: 75 },
  { name: "Utility Evidence Review", sc: 75 },
  { name: "Supported Live Product Test", sc: 200 },
  { name: "Combined Intelligence Report", sc: 300 },
];

/** Display price = round(price × (1 − discount)), halves rounded up. */
export function discountedPrice(sc: number, discountPct: number): number {
  return Math.floor(sc * (1 - discountPct / 100) + 0.5);
}

export const LOCK_DISCLOSURE = [
  "Lock address",
  "Lock start date",
  "Unlock date",
  "Beneficial owner",
  "Intended use",
  "Admin permissions",
  "Post-unlock policy",
];

export type RoadmapItem = { month: string; name: string; items: string[] };

export const ROADMAP: { stage: "NOW" | "NEXT" | "LATER"; note: string; items: RoadmapItem[] }[] = [
  {
    stage: "NOW",
    note: "Built, launching",
    items: [
      {
        month: "Dec 2026",
        name: "Genesis",
        items: [
          "Official website",
          "Solana wallet sign-in",
          "Investigate v1",
          "Proof of Utility v1 + basic Live Test",
          "Dev DNA & Shadow Holders (basic)",
          "Discover & Utility Discovery",
          "Watchlist & Case Files",
          "Membership & credits",
        ],
      },
    ],
  },
  {
    stage: "NEXT",
    note: "Planned",
    items: [
      {
        month: "Jan 2027",
        name: "Intelligence Expansion",
        items: ["Expanded developer history", "Developer watchlists", "Basic monitoring", "In-app alerts"],
      },
      {
        month: "Feb 2027",
        name: "Proof of Utility 2.0",
        items: ["More Live Test scenarios", "Public API testing", "Enhanced GitHub analysis", "Better evidence reports"],
      },
    ],
  },
  {
    stage: "LATER",
    note: "Further out",
    items: [
      { month: "Mar 2027", name: "Deception Detection", items: ["Clone Hunter", "Impersonation indicators", "Shill Detector beta"] },
      { month: "Apr 2027", name: "Market Risk Tools", items: ["Exit Simulator", "Liquidity impact", "Slippage scenarios"] },
      { month: "May 2027", name: "Advanced Discovery", items: ["Alpha Intelligence", "Narrative intelligence", "Personalized discovery"] },
      { month: "Jun 2027", name: "Intelligence Network", items: ["Telegram alerts", "API access", "Multi-chain preparation"] },
    ],
  },
];

/** Shipped log. Add an entry (with date) each time something actually goes live. */
export const SHIPPED: { date: string; product: string; title: string }[] = [];

export const FAQ = [
  {
    q: "Is SKEPTIC a scam detector?",
    a: "No. It is a research platform. It shows observable evidence and classifies detected risk. A low detected risk does not mean a token is safe.",
  },
  {
    q: "Do I need SKPT to use it?",
    a: "No. The free tier includes 3 basic scans per day, the discovery feed, and one utility check per month.",
  },
  {
    q: "What happens if a product can't be tested?",
    a: "The result is marked Inconclusive or Unverified. SKEPTIC never labels a project fraudulent just because a test could not run.",
  },
  {
    q: "What does a successful Live Test prove?",
    a: "Only that the tested interaction behaved as observed under the documented test conditions. It does not measure quality or the full capabilities of the product.",
  },
  {
    q: "Does SKEPTIC need my private key?",
    a: "Never. Wallet sign-in only proves ownership through a signed message. SKEPTIC never holds keys or sends transactions for you.",
  },
  {
    q: "Are wallet relationships confirmed?",
    a: "No. Shadow Holders shows potential relationships, such as shared funding, and labels them that way. They are not proof of common ownership.",
  },
  {
    q: "What are Intelligence Credits?",
    a: "Credits (SC) are internal usage units for premium actions, bought with USDC. They are not a tradable token. The cost is shown before every run, and failed runs are not charged.",
  },
  {
    q: "When does it launch?",
    a: "The Genesis release is targeted for December 2026. Each feature is marked live only once it works with real data.",
  },
];

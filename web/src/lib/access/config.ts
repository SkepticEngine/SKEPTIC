/**
 * The access model from the spec (Part 3): free allowance, SKPT holder tiers, and
 * Intelligence Credits (SC). Safe to import on the client: no secrets here.
 *
 * Decisions the spec left open are answered here (see TASKS.md "Keputusan"); each one
 * is marked DECISION so it is easy to find and change.
 */

/**
 * Links to the Membership & Credits page (sidebar, top bar chip, Home card, usage card,
 * "Buy credits"). Off for now at the owner's request: the page and the membership,
 * credit and allowance rules keep working, only the ways to open the page are disabled.
 * Set true to bring the links back.
 */
export const MEMBERSHIP_LINKS = false;

/**
 * Paid research buttons (Advanced Investigation, Detailed DEV DNA, Expanded Holder
 * Analysis, Combined Report, Utility Evidence Review, Live Test) and the texts offering
 * them. Nobody can buy credits while the page above is closed, so they are hidden with
 * it. The paid API routes and billing rules are unchanged.
 */
export const PAID_ACTIONS: boolean = MEMBERSHIP_LINKS;

export type TierId = "FREE" | "SCOUT" | "ANALYST" | "INVESTIGATOR";

export type Tier = {
  id: TierId;
  /** Minimum SKPT held to qualify. */
  minSkpt: number;
  supplyShare: string | null;
  scansPerDay: number;
  utilityChecksPerMonth: number;
  watchlist: number;
  /** DECISION (6): Case Files kept per tier. */
  caseFiles: number;
  discountPct: number;
  /** DECISION (2): "expanded DEV DNA, Shadow Holders and discovery" for holder tiers. */
  expanded: {
    /** Newest-history pages DEV DNA reads (100 transactions each). */
    devDnaPages: number;
    /** Top personal wallets Shadow Holders analyses. */
    shadowWallets: number;
    /** Tokens in the Discover feed. */
    discoverTokens: number;
  };
};

export const TIERS: Tier[] = [
  {
    id: "FREE",
    minSkpt: 0,
    supplyShare: null,
    scansPerDay: 3,
    utilityChecksPerMonth: 1,
    watchlist: 5,
    caseFiles: 20,
    discountPct: 0,
    expanded: { devDnaPages: 5, shadowWallets: 15, discoverTokens: 30 },
  },
  {
    id: "SCOUT",
    minSkpt: 100_000,
    supplyShare: "0.01%",
    scansPerDay: 10,
    utilityChecksPerMonth: 3,
    watchlist: 20,
    caseFiles: 100,
    discountPct: 5,
    expanded: { devDnaPages: 8, shadowWallets: 20, discoverTokens: 45 },
  },
  {
    id: "ANALYST",
    minSkpt: 500_000,
    supplyShare: "0.05%",
    scansPerDay: 25,
    utilityChecksPerMonth: 8,
    watchlist: 50,
    caseFiles: 300,
    discountPct: 10,
    expanded: { devDnaPages: 12, shadowWallets: 25, discoverTokens: 60 },
  },
  {
    id: "INVESTIGATOR",
    minSkpt: 2_000_000,
    supplyShare: "0.20%",
    scansPerDay: 50,
    utilityChecksPerMonth: 20,
    watchlist: 150,
    caseFiles: 1000,
    discountPct: 20,
    expanded: { devDnaPages: 20, shadowWallets: 30, discoverTokens: 60 },
  },
];

export const tierById = (id: TierId): Tier => TIERS.find((t) => t.id === id)!;

/** The highest tier the balance qualifies for. */
export function tierFor(skpt: number): Tier {
  let best = TIERS[0];
  for (const t of TIERS) if (skpt >= t.minSkpt) best = t;
  return best;
}

export function nextTier(t: Tier): Tier | null {
  const i = TIERS.findIndex((x) => x.id === t.id);
  return TIERS[i + 1] ?? null;
}

/* ---------------- credits ---------------- */

export type ServiceId =
  | "advanced_investigation"
  | "detailed_dev_dna"
  | "expanded_holders"
  | "utility_review"
  | "live_test"
  | "combined_report";

export type Service = { id: ServiceId; name: string; sc: number; what: string };

/**
 * DECISION (1, 7): what each paid service runs.
 * Prices are the spec's proposals and must be checked against real operating costs.
 */
export const SERVICES: Record<ServiceId, Service> = {
  advanced_investigation: {
    id: "advanced_investigation",
    name: "Advanced Investigation",
    sc: 50,
    what: "Investigate plus a full holder count (up to 10,000 accounts) and a deeper deployer history. Also the way to keep investigating once the daily allowance is used.",
  },
  detailed_dev_dna: {
    id: "detailed_dev_dna",
    name: "Detailed DEV DNA",
    sc: 75,
    what: "DEV DNA over the deployer's last 3,000 transactions instead of 500: more past deployments and funding sources.",
  },
  expanded_holders: {
    id: "expanded_holders",
    name: "Expanded Holder Analysis",
    sc: 75,
    what: "Shadow Holders across the top 40 personal wallets instead of 15.",
  },
  utility_review: {
    id: "utility_review",
    name: "Utility Evidence Review",
    sc: 75,
    what: "A Proof of Utility check (website, GitHub, on-chain) once the monthly allowance is used.",
  },
  live_test: {
    id: "live_test",
    name: "Supported Live Product Test",
    sc: 200,
    what: "A sandboxed browser opens the product and runs one safe, predefined interaction, with screenshot and log as evidence.",
  },
  combined_report: {
    id: "combined_report",
    name: "Combined Intelligence Report",
    sc: 300,
    what: "Advanced Investigation, Detailed DEV DNA, Expanded Holder Analysis and a Utility Evidence Review for one token, saved together as one Case File.",
  },
};

export const PAID = {
  /** Advanced Investigation reads holder pages up to this many (1,000 accounts each). */
  holderPages: 10,
  devDnaPages: 30,
  shadowWallets: 40,
};

/** Display price = round(price × (1 − discount)), halves rounded up. */
export function discounted(sc: number, discountPct: number): number {
  return Math.floor(sc * (1 - discountPct / 100) + 0.5);
}

export function priceFor(service: ServiceId, tier: Tier): { listPrice: number; discountPct: number; price: number } {
  const listPrice = SERVICES[service].sc;
  return { listPrice, discountPct: tier.discountPct, price: discounted(listPrice, tier.discountPct) };
}

export type PackageId = "starter" | "trader" | "researcher" | "pro";
export type CreditPackage = { id: PackageId; name: string; usd: number; credits: number };

export const PACKAGES: CreditPackage[] = [
  { id: "starter", name: "Starter", usd: 5, credits: 500 },
  { id: "trader", name: "Trader", usd: 10, credits: 1_100 },
  { id: "researcher", name: "Researcher", usd: 25, credits: 3_000 },
  { id: "pro", name: "Pro", usd: 50, credits: 6_500 },
];

/** DECISION (3): a used-up allowance blocks basic use until it resets; paid services stay open. */
export const ALLOWANCE_RESET = "00:00 UTC";
/** DECISION (8): anyone can scan without signing in; the free allowance is then counted per IP. */
export const ANONYMOUS_SCANS = true;

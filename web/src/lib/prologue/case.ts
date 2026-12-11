/**
 * "Case of the day" for the landing prologue: one real token from today's DISCOVER
 * feed, with one exhibit per lead read from the real engines.
 *
 *   contract → Investigate      money   → Shadow Holders
 *   product  → stored Proof of Utility report (never run automatically)
 *   builder  → Dev DNA
 *
 * Picked and built once per UTC day, then served from memory and from a small JSON
 * file (`.data/prologue`, git-ignored) so a server restart does not spend Helius
 * credits again. Every exhibit either carries real values with evidence links or
 * says plainly why it is unavailable. Nothing is filled from guesses.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDiscoverFeed, type DiscoverItem } from "../discover";
import { devDna } from "../dev-dna";
import { investigate, type InvestigationReport } from "../investigate";
import type { Evidence, Finding, RiskLevel } from "../investigate/types";
import { shadowHolders } from "../shadow-holders";
import { evidenceStore, targetKey } from "../utility/storage";

export type Fact = { label: string; value: string; tone?: "ok" | "warn" | "bad" };

export type Exhibit =
  | { status: "ok"; headline: string; facts: Fact[]; evidence: Evidence[]; link: { label: string; href: string } }
  | { status: "unavailable"; reason: string; link: { label: string; href: string } };

export type CaseFile = {
  version: 1;
  day: string;
  pickedAt: string;
  token: { mint: string; name: string | null; symbol: string | null; icon: string | null; ageHours: number | null };
  whyPicked: string;
  detection: { sourceUrl: string; firstSeenAt: string };
  risk: { level: RiskLevel; label: string; drivers: string[] } | null;
  leads: { contract: Exhibit; money: Exhibit; product: Exhibit; builder: Exhibit };
  disclaimer: string;
};

const DIR = path.join(process.env.UTILITY_DATA_DIR ? path.dirname(process.env.UTILITY_DATA_DIR) : path.join(process.cwd(), ".data"), "prologue");
const memory = new Map<string, CaseFile>();
const pending = new Map<string, Promise<CaseFile>>();

const today = () => new Date().toISOString().slice(0, 10);
const short = (a: string) => (a.length > 10 ? `${a.slice(0, 4)}…${a.slice(-4)}` : a);
const pct = (n: number) => `${Number(n.toFixed(1))}%`;
const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : "The check could not be completed.");
const SEV = { high: 0, elevated: 1, moderate: 2, info: 3, ok: 4 } as const;

export async function getCaseOfTheDay(): Promise<CaseFile> {
  const day = today();
  const hit = memory.get(day);
  if (hit) return hit;
  const stored = await readStored(day);
  if (stored) {
    memory.set(day, stored);
    return stored;
  }
  const inflight = pending.get(day);
  if (inflight) return inflight;
  const p = buildCase(day)
    .then(async (c) => {
      memory.set(day, c);
      await store(c).catch(() => {});
      return c;
    })
    .finally(() => pending.delete(day));
  pending.set(day, p);
  return p;
}

async function readStored(day: string): Promise<CaseFile | null> {
  try {
    return JSON.parse(await readFile(path.join(DIR, `case-${day}.json`), "utf8")) as CaseFile;
  } catch {
    return null;
  }
}

async function store(c: CaseFile) {
  await mkdir(DIR, { recursive: true });
  await writeFile(path.join(DIR, ".gitignore"), "*\n", { flag: "wx" }).catch(() => {});
  await writeFile(path.join(DIR, `case-${c.day}.json`), JSON.stringify(c, null, 2));
}

/**
 * Pick: a token with a stored Proof of Utility report first (it has the most to show),
 * else the busiest token by 24h volume that is at least 2 hours old, has liquidity and
 * 100+ holders. pump.fun mints are preferred because Dev DNA resolves their deployer.
 */
function pick(items: DiscoverItem[]): { item: DiscoverItem; why: string } | null {
  const ok = items.filter((i) => i.market.status === "ok" && i.liquidity.status === "ok");
  const checked = ok.find((i) => i.utility.status === "checked");
  if (checked) return { item: checked, why: "It is in today's Discover feed and already has a stored Proof of Utility report." };
  const vol = (i: DiscoverItem) => (i.market.status === "ok" ? (i.market.data.volume.h24 ?? 0) : 0);
  const eligible = ok
    .filter((i) => (i.age.status === "ok" ? i.age.data.ageHours >= 2 : false))
    .filter((i) => (i.liquidity.status === "ok" ? i.liquidity.data.dexLiquidityUsd > 0 || !!i.liquidity.data.bondingCurve : false))
    .filter((i) => (i.holders.status === "ok" ? i.holders.data.count >= 100 : false))
    .sort((a, b) => Number(b.mint.endsWith("pump")) - Number(a.mint.endsWith("pump")) || vol(b) - vol(a));
  if (eligible[0]) return { item: eligible[0], why: "The busiest token in today's Discover feed that is at least 2 hours old, with liquidity and 100+ holders." };
  if (ok[0]) return { item: ok[0], why: "The most recently detected token in today's Discover feed." };
  return items[0] ? { item: items[0], why: "The most recently detected token in today's Discover feed." } : null;
}

async function buildCase(day: string): Promise<CaseFile> {
  const feed = await getDiscoverFeed({ limit: 30 });
  const picked = pick(feed.items);
  if (!picked) throw new Error("The Discover feed is empty right now.");
  const { item, why } = picked;
  const mint = item.mint;
  const reportHref = `/app/investigate/${mint}`;

  const [inv, shadow, dna, utility] = await Promise.allSettled([
    investigate(mint, { summary: false }),
    shadowHolders(mint),
    devDna(mint),
    latestUtility(mint),
  ]);

  const report = inv.status === "fulfilled" ? inv.value : null;
  return {
    version: 1,
    day,
    pickedAt: new Date().toISOString(),
    token: {
      mint,
      name: item.name ?? report?.token.name ?? null,
      symbol: item.symbol ?? report?.token.symbol ?? null,
      icon: item.icon,
      ageHours: item.age.status === "ok" ? Math.round(item.age.data.ageHours) : null,
    },
    whyPicked: why,
    detection: { sourceUrl: item.detection.sourceUrl, firstSeenAt: item.detection.firstSeenAt },
    risk: report ? { level: report.classification.level, label: report.classification.label, drivers: report.classification.drivers } : null,
    leads: {
      contract: inv.status === "fulfilled" ? contractExhibit(inv.value) : { status: "unavailable", reason: errMsg(inv.reason), link: { label: "Open Investigate", href: reportHref } },
      money:
        shadow.status === "fulfilled"
          ? moneyExhibit(shadow.value, reportHref)
          : { status: "unavailable", reason: errMsg(shadow.reason), link: { label: "Open the holder analysis", href: reportHref } },
      product: utility.status === "fulfilled" ? utility.value : { status: "unavailable", reason: errMsg(utility.reason), link: { label: "Verify this project", href: `/app/verify?mint=${mint}` } },
      builder:
        dna.status === "fulfilled"
          ? builderExhibit(dna.value, reportHref)
          : { status: "unavailable", reason: errMsg(dna.reason), link: { label: "Open Dev DNA", href: reportHref } },
    },
    disclaimer: "Picked automatically from the live feed for illustration. Not a recommendation, and a low detected risk does not mean a token is safe.",
  };
}

function topFinding(findings: Finding[], sections?: Finding["section"][]): Finding | null {
  const f = findings.filter((x) => !sections || sections.includes(x.section)).sort((a, b) => SEV[a.severity] - SEV[b.severity]);
  return f[0] ?? null;
}

function contractExhibit(r: InvestigationReport): Exhibit {
  const facts: Fact[] = [];
  const c = r.sections.contract;
  if (c.status === "ok") {
    facts.push({ label: "Mint authority", value: c.data.mintAuthority ? `Active (${short(c.data.mintAuthority)})` : "Revoked", tone: c.data.mintAuthority ? "bad" : "ok" });
    facts.push({ label: "Freeze authority", value: c.data.freezeAuthority ? `Active (${short(c.data.freezeAuthority)})` : "None", tone: c.data.freezeAuthority ? "bad" : "ok" });
  }
  const l = r.sections.liquidity;
  if (l.status === "ok") {
    const curve = l.data.bondingCurve;
    facts.push({ label: "Liquidity", value: curve && !curve.complete ? `${curve.quoteAmount !== null ? curve.quoteAmount.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "?"} ${curve.quoteSymbol} on the pump.fun curve` : usd(l.data.totalLiquidityUsd) });
  }
  const h = r.sections.holders;
  if (h.status === "ok") facts.push({ label: "Top 10 wallets hold", value: pct(h.data.top10WalletsPct), tone: h.data.top10WalletsPct >= 30 ? "warn" : undefined });
  const lead = topFinding(r.findings);
  return {
    status: "ok",
    headline: lead ? lead.title : `Detected risk: ${r.classification.label}.`,
    facts: [{ label: "Detected risk", value: r.classification.label, tone: r.classification.level === "LOW" ? "ok" : r.classification.level === "MODERATE" ? "warn" : "bad" }, ...facts],
    evidence: (lead?.evidence ?? []).slice(0, 2),
    link: { label: "Open the full report", href: `/app/investigate/${r.mint}` },
  };
}

function moneyExhibit(s: Awaited<ReturnType<typeof shadowHolders>>, href: string): Exhibit {
  const groups = s.fundingGroups;
  const biggest = [...groups].sort((a, b) => b.pctOfSupply - a.pctOfSupply)[0];
  const facts: Fact[] = [
    { label: "Wallets analysed", value: `Top ${s.scope.walletsAnalysed} (${pct(s.scope.analysedPct)} of supply)` },
    { label: "Shared funding groups", value: groups.length ? `${groups.length} · POTENTIAL` : "None observed", tone: groups.length ? "warn" : "ok" },
  ];
  if (biggest) facts.push({ label: "Largest group holds", value: `${pct(biggest.pctOfSupply)} across ${biggest.wallets.length} wallets`, tone: "warn" });
  const cluster = [...s.clusters].sort((a, b) => b.pctOfSupply - a.pctOfSupply)[0];
  facts.push(
    cluster
      ? { label: "Connected wallet clusters", value: `${s.clusters.length} · largest ${pct(cluster.pctOfSupply)} · POTENTIAL`, tone: "warn" }
      : { label: "Connected wallet clusters", value: "None observed", tone: "ok" },
  );
  if (s.deployerFunded) facts.push({ label: "Funded by the deployer", value: `${s.deployerFunded.wallets.length} wallets · ${pct(s.deployerFunded.pctOfSupply)}`, tone: "bad" });
  const f = [...s.findings].sort((a, b) => SEV[a.severity] - SEV[b.severity])[0];
  return {
    status: "ok",
    headline: biggest ? `POTENTIAL: ${biggest.summary}` : (f?.title ?? `No shared funding observed among the top ${s.scope.walletsAnalysed} wallets.`),
    facts,
    evidence: (biggest?.evidence ?? f?.evidence ?? []).slice(0, 2),
    link: { label: "Open the holder analysis", href },
  };
}

function builderExhibit(d: Awaited<ReturnType<typeof devDna>>, href: string): Exhibit {
  const facts: Fact[] = [{ label: "Deployer", value: short(d.subject.wallet) }];
  const dep = d.sections.deployments;
  if (dep.status === "ok") {
    const others = dep.data.deployments.filter((x) => x.mint !== d.subject.inputMint).length;
    facts.push({
      label: "Other tokens deployed",
      value: `${others === 0 ? "None found" : `${others} found`}${d.coverage.complete ? "" : " (only part of the wallet history was scanned)"}`,
      tone: others >= 5 ? "warn" : undefined,
    });
  }
  const fund = d.sections.funding;
  if (fund.status === "ok" && fund.data.first) {
    const f = fund.data.first;
    facts.push({ label: "First funded by", value: `${f.label ? f.label.name : short(f.from)} · ${f.sol.toFixed(2)} SOL` });
  }
  const top = d.findings.find((f) => f.severity === "moderate");
  const others = dep.status === "ok" ? dep.data.deployments.filter((x) => x.mint !== d.subject.inputMint).length : null;
  return {
    status: "ok",
    headline:
      top?.title ??
      (others === null
        ? `Deployer ${short(d.subject.wallet)} identified; the deployment history could not be read.`
        : others === 0
          ? `Deployer ${short(d.subject.wallet)}: no other tokens found in the history that was scanned.`
          : `Deployer ${short(d.subject.wallet)} has launched ${others} other token${others === 1 ? "" : "s"}.`),
    facts,
    evidence: [...(d.subject.resolutionEvidence ? [d.subject.resolutionEvidence] : []), ...(top?.evidence ?? [])].slice(0, 2),
    link: { label: "Open Dev DNA", href },
  };
}

async function latestUtility(mint: string): Promise<Exhibit> {
  const verifyHref = `/app/verify?mint=${mint}`;
  const store = evidenceStore();
  const [latest] = await store.listByTarget(targetKey({ input: { mint } }), 1);
  if (!latest) {
    return {
      status: "unavailable",
      reason: "Nobody has verified this project yet. SKEPTIC never runs a product test on its own; a check starts when someone asks for one.",
      link: { label: "Verify this project", href: verifyHref },
    };
  }
  const r = await store.get(latest.id);
  if (!r) return { status: "unavailable", reason: "The stored report could not be read.", link: { label: "Verify this project", href: verifyHref } };
  const facts: Fact[] = r.checks.map((c) => ({
    label: `${c.letter} · ${c.name}`,
    value: c.result,
    tone: c.status === "evidence" ? "ok" : c.status === "contradiction" ? "bad" : c.status === "blocked" ? "warn" : undefined,
  }));
  if (r.liveTest) facts.push({ label: "B · Live Test", value: r.liveTest.summary, tone: r.liveTest.result === "passed" ? "ok" : "warn" });
  return {
    status: "ok",
    headline: `${r.classification.label}, checked ${r.createdAt.slice(0, 16).replace("T", " ")} UTC.`,
    facts,
    evidence: [],
    link: { label: "Open the verification report", href: `/app/verify/${r.id}` },
  };
}

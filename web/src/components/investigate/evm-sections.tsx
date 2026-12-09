"use client";

/* Report cards for EVM tokens (Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium). Same building blocks and
   wording rules as the Solana cards; links go to the token's own chain explorer. */

import { EVM_CHAINS, explorer, type EvmChainId } from "@/lib/chains";
import type { EvmActivityData, EvmContractData, EvmDeployerData, EvmLiquidityData, EvmReport } from "@/lib/investigate/evm/types";
import { liquidityIsPartial, POOL_CAP_NOTE } from "@/lib/investigate/liquidity";
import { mispricedNote } from "@/lib/investigate/pool-price";
import type { HoldersData, Section } from "@/lib/investigate/types";
import { ago, duration, num, pct, safeHref, usd, utc } from "./format";
import { Panel, ICON } from "./overview";
import { Bar } from "./sections";
import { AddressChip, Card, EvidenceLink, KV, Note, Unavailable, type Tone } from "./ui";

type Row = { k: React.ReactNode; v: React.ReactNode; tone?: Tone; title?: string };

/** null: no source said, so the fact is not checked (unknown, not absent). */
const yesNo = (v: boolean | null, yes: string, no: string, bad: Tone = "warn"): { v: string; tone: Tone } =>
  v === null ? { v: "not checked", tone: "faint" } : v ? { v: yes, tone: bad } : { v: no, tone: "ok" };

const taxText = (n: number | null) => (n === null ? "—" : `${Number(n.toFixed(2))}%`);

export function EvmContractCard({ chain, address, contract, span = 6 }: { chain: EvmChainId; address: string; contract: Section<EvmContractData>; span?: 6 | 12 }) {
  if (contract.status !== "ok")
    return (
      <Card span={span} title="Contract & permissions">
        <Unavailable reason={contract.reason} />
      </Card>
    );
  const c = contract.data;
  const o = c.owner;
  const controlled = !o.renounced || o.hidden === true || o.canTakeBack === true;
  const power = (v: boolean | null, label: string): Row => {
    const r = yesNo(v, controlled ? "yes" : "in code, renounced", "no");
    return { k: label, v: r.v, tone: v && !controlled ? "plain" : r.tone };
  };
  const sim = c.trading.simulation;
  const rows: Row[] = [
    { k: "Standard", v: c.standard },
    { k: "Source code", ...yesNo(c.verified === null ? null : !c.verified, "not verified", "verified", "bad") },
    { k: "Upgradeable proxy", ...yesNo(c.proxy.isProxy, "yes", "no") },
    {
      k: "Owner",
      v: o.address ? (o.renounced ? "renounced" : <AddressChip address={o.address} href={explorer.address(chain, o.address)} label="owner" />) : "none found",
      tone: o.address && !o.renounced ? "warn" : o.renounced ? "ok" : "faint",
    },
    ...(o.hidden ? [{ k: "Hidden owner", v: "yes", tone: "bad" as Tone }] : []),
    ...(o.canTakeBack ? [{ k: "Ownership reclaimable", v: "yes", tone: "bad" as Tone }] : []),
    power(c.powers.mint, "Mint new tokens"),
    power(c.powers.pause, "Pause transfers"),
    power(c.powers.blacklist, "Blacklist wallets"),
    power(c.powers.setTaxes, "Change taxes"),
    power(c.powers.changeBalance, "Change balances"),
    {
      k: "Sell simulation",
      v: !sim || !sim.ran ? "not checked" : sim.buyFailed ? "buy failed" : sim.isHoneypot ? "sell failed" : "buy and sell went through",
      tone: !sim || !sim.ran ? "faint" : sim.buyFailed || sim.isHoneypot ? "bad" : "ok",
    },
    { k: "Buy / sell tax", v: `${taxText(sim?.ran && sim.buyTax !== null ? sim.buyTax : c.trading.buyTax)} / ${taxText(sim?.ran && sim.sellTax !== null ? sim.sellTax : c.trading.sellTax)}` },
  ];
  // a Uniswap v4 pool's hook keeping part of the trade: the pool's fee, shown apart from the tax
  if (sim?.ran && sim.hookFee) rows.push({ k: "Pool fee (hook)", v: `${taxText(sim.hookFee.buy)} / ${taxText(sim.hookFee.sell)}` });
  if (c.cex.length) rows.push({ k: "Listed on exchanges", v: c.cex.slice(0, 3).join(", ") + (c.cex.length > 3 ? ` +${c.cex.length - 3}` : "") });
  const sources = [
    c.sources.goplus && "GoPlus",
    c.sources.honeypotIs && "honeypot.is",
    c.sources.etherscan && "Etherscan",
    c.sources.pulsescan &&
      `${c.codeSource ?? EVM_CHAINS[chain].explorer.name}${c.powersFrom === "code" ? " (verified code, read by SKEPTIC)" : c.powersFrom === "bytecode" ? " (function list, read by SKEPTIC)" : ""}`,
    c.sources.simulation && `SKEPTIC's trade simulation${sim?.pool && sim.pool !== "v2" ? ` (Uniswap ${sim.pool})` : ""}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Card span={span} title="Contract & permissions" action={<EvidenceLink compact ev={{ label: "contract code", url: explorer.code(chain, address) }} />}>
      <KV rows={rows} />
      <Note>
        Read by {sources || "no source"}. Owner functions matter while someone controls the contract; a simulation shows today&apos;s rules only.
        {c.powersFrom === null && c.powersNote ? ` ${c.powersNote}` : ""}
        {c.notes.length ? ` Not read: ${c.notes.join(" ")}` : ""}
      </Note>
    </Card>
  );
}

export function EvmLiquidityCard({ chain, liquidity, span = 6 }: { chain: EvmChainId; liquidity: Section<EvmLiquidityData>; span?: 6 | 12 }) {
  if (liquidity.status !== "ok")
    return (
      <Card span={span} title="Liquidity">
        <Unavailable reason={liquidity.reason} />
      </Card>
    );
  const l = liquidity.data;
  const main = l.pairs[0];
  const partial = liquidityIsPartial(l);
  const atLeast = partial ? "≥ " : "";
  const mc = l.marketCapUsd ?? l.fdvUsd;
  const rows: Row[] = [];
  if (main)
    rows.push({
      k: "Main pool",
      v: (
        <a href={safeHref(main.url)} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
          {main.dex} · {main.quoteSymbol} ↗
        </a>
      ),
    });
  rows.push(
    { k: "DEX liquidity", v: l.pricedPairCount ? `${atLeast}${usd(l.totalLiquidityUsd)}` : "not reported", tone: l.pricedPairCount ? "plain" : "faint" },
    { k: "Pools found", v: `${l.pairCount}${partial ? "+" : ""}` },
  );
  if (mc && l.pricedPairCount) {
    const ratio = (l.totalLiquidityUsd / mc) * 100;
    rows.push({ k: `Liquidity / ${l.marketCapUsd ? "MC" : "FDV"}`, v: `${atLeast}${pct(ratio, ratio < 1 ? 3 : 1)}` });
  }
  if (l.marketCapUsd !== null) rows.push({ k: "Market cap (DexScreener)", v: usd(l.marketCapUsd) });
  else if (l.fdvUsd !== null) rows.push({ k: "FDV (DexScreener)", v: usd(l.fdvUsd) });
  if (l.volume24hUsd !== null) rows.push({ k: "24h volume", v: `${atLeast}${usd(l.volume24hUsd)}` });
  if (l.priceUsd !== null) rows.push({ k: "Price", v: usd(l.priceUsd) });
  if (l.lp) {
    rows.push(
      { k: "LP burned", v: pct(l.lp.burnedPct, 1) },
      { k: "LP locked", v: pct(l.lp.lockedPct, 1) },
      ...(l.lp.tokenContractPct ? [{ k: "LP in token contract", v: pct(l.lp.tokenContractPct, 1) }] : []),
    );
  } else rows.push({ k: "LP lock / burn", v: "not readable", tone: "faint" });
  return (
    <Card span={span} title="Liquidity">
      {l.pairCount === 0 ? <Unavailable title="No pools found" reason={`DexScreener lists no pool for this token on ${EVM_CHAINS[chain].name}.`} /> : <KV rows={rows} />}
      {l.lp &&
        (l.lp.mainPoolSharePct !== undefined ? (
          <Note>
            LP figures cover the main pool{l.lp.mainPoolSharePct != null ? `, which holds ${pct(l.lp.mainPoolSharePct, 1)} of the token's DEX liquidity` : ""}; the other pools are not checked.
          </Note>
        ) : (
          <Note>
            LP figures cover v2-style pools{l.lp.v2SharePct != null ? `, which hold ${pct(l.lp.v2SharePct, 1)} of the token's DEX liquidity` : ""}. v3 and v4 positions are NFTs and are not checked.
          </Note>
        ))}
      {!!l.mispricedPairCount && <Note>{mispricedNote(l.mispricedPairCount)}</Note>}
      {partial && <Note>{POOL_CAP_NOTE}</Note>}
      {l.earliestPairAt && <Note>First pool created {utc(l.earliestPairAt)}.</Note>}
    </Card>
  );
}

export function EvmHoldersCard({
  holders,
  total,
  source = "GoPlus",
  span = 12,
}: {
  holders: Section<HoldersData>;
  total?: EvmReport["holderCount"];
  /** Who listed the holders (EvmReport.holderSource). */
  source?: string;
  span?: 4 | 12;
}) {
  if (holders.status !== "ok")
    return (
      <Card span={span} title="Holder concentration">
        <Unavailable reason={holders.reason} />
      </Card>
    );
  const h = holders.data;
  const excludedPct = Math.round(h.holders.filter((x) => x.programControlled).reduce((s, x) => s + x.pctOfSupply, 0) * 100) / 100;
  return (
    <Card span={span} title="Holder concentration">
      {total?.status === "ok" && (
        <p className="mb-3.5 flex items-baseline justify-between gap-3 border-b border-border pb-3">
          <span className="text-[0.8125rem] text-muted">Total holders</span>
          <span className="font-mono text-lg" title={`Reported by ${total.data.source}`}>
            {num(total.data.count)}
          </span>
        </p>
      )}
      <div className="flex flex-col gap-3.5">
        <Bar label="Top 10 wallets" value={h.top10WalletsPct} refs={[30, 50]} />
        <Bar label="Largest wallet" value={h.largestWallet?.pctOfSupply ?? 0} refs={[10, 20]} />
        <Bar label="Top 10 holders" value={h.top10Pct} hint="incl. pools, locks & contracts" />
      </div>
      <Note>
        Share of supply among the {h.sampled} largest holders, as reported by {source}.
        {excludedPct > 0 ? ` Pools, locks, burn addresses and other contracts hold ${pct(excludedPct)} and are left out of "wallets".` : ""}
        {source === "GoPlus" ? " A full holder list on EVM chains needs a paid data plan." : ""}
      </Note>
    </Card>
  );
}

export function EvmHolderTable({ chain, address, holders, source = "GoPlus" }: { chain: EvmChainId; address: string; holders: Section<HoldersData>; source?: string }) {
  if (holders.status !== "ok")
    return (
      <Card title="Largest holders">
        <Unavailable reason={holders.reason} />
      </Card>
    );
  const h = holders.data;
  return (
    <Card title="Largest holders" action={<EvidenceLink compact ev={{ label: "Holder list", url: explorer.holders(chain, address) }} />}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-[0.8125rem]">
          <thead className="font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-faint">
            <tr>
              <th className="py-2 font-normal">#</th>
              <th className="py-2 font-normal">Address</th>
              <th className="py-2 font-normal">Type</th>
              <th className="py-2 text-right font-normal">Amount</th>
              <th className="py-2 text-right font-normal">Supply</th>
            </tr>
          </thead>
          <tbody>
            {h.holders.map((x, i) => (
              <tr key={x.tokenAccount} className="border-t border-border">
                <td className="py-2 font-mono text-faint">{i + 1}</td>
                <td className="py-2">
                  <AddressChip address={x.tokenAccount} href={explorer.address(chain, x.tokenAccount)} label="holder" />
                </td>
                <td className="max-w-[220px] truncate py-2 text-muted" title={x.label ?? undefined}>
                  {x.label ?? "Wallet"}
                </td>
                <td className="py-2 text-right font-mono">{num(x.amount)}</td>
                <td className="py-2 text-right font-mono">{pct(x.pctOfSupply)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Note>
        {source === "GoPlus"
          ? "GoPlus reports the 10 largest holders of an EVM token on its free plan."
          : `The ${h.sampled} largest holders as listed by ${source}; the full list is on its holder page.`}
      </Note>
    </Card>
  );
}

export function EvmDeployerCard({ chain, deployer, span = 6 }: { chain: EvmChainId; deployer: Section<EvmDeployerData>; span?: 6 | 12 }) {
  if (deployer.status !== "ok")
    return (
      <Card span={span} title="Deployer">
        <Unavailable reason={deployer.reason} />
      </Card>
    );
  const d = deployer.data;
  const rows: Row[] = [
    { k: "Creator", v: d.address ? <AddressChip address={d.address} href={explorer.address(chain, d.address)} label="creator" /> : "unknown", tone: d.address ? "plain" : "faint" },
    { k: "Created", v: d.createdAt ? `${utc(d.createdAt)} (${ago(d.createdAt)})` : "not read", tone: d.createdAt ? "plain" : "faint" },
    { k: `${EVM_CHAINS[chain].native} balance`, v: d.nativeBalance !== null ? `${num(d.nativeBalance, 4)} ${EVM_CHAINS[chain].native}` : "unknown", tone: d.nativeBalance === null ? "faint" : "plain" },
    { k: "Creator's share of supply", v: d.creatorPct !== null ? pct(d.creatorPct) : "not reported", tone: d.creatorPct === null ? "faint" : d.creatorPct >= 5 ? "warn" : "plain" },
    {
      k: "Read from",
      v:
        d.source === "etherscan"
          ? "Etherscan"
          : d.source === "blockscout"
            ? "Blockscout"
            : d.source === "pulsescan"
              ? EVM_CHAINS[chain].explorer.name
              : d.source === "first-mint"
                ? "The token's first mint (public node)"
                : "GoPlus",
    },
    ...(d.copiedAtFork ? [{ k: "Origin", v: "copied from Ethereum at PulseChain's launch", tone: "warn" as Tone }] : []),
  ];
  return (
    <Card span={span} title="Deployer" action={d.creationTx ? <EvidenceLink compact ev={{ label: "creation tx", url: explorer.tx(chain, d.creationTx) }} /> : undefined}>
      <KV rows={rows} />
      <Note>Deployer history (DEV DNA) and linked wallets (Shadow Holders) are Solana-only for now.</Note>
    </Card>
  );
}

export function EvmTransfersCard({ chain, activity, span = 6 }: { chain: EvmChainId; activity: Section<EvmActivityData>; span?: 6 | 12 }) {
  const t = activity.status === "ok" ? activity.data.transfers : null;
  return (
    <Card span={span} title="Token transfers">
      {t ? (
        <>
          <KV
            rows={[
              { k: "Transfers", v: num(t.count) },
              { k: "Blocks read", v: num(t.blocks) },
              { k: "Time covered", v: duration(t.spanMinutes / 60) },
              {
                k: "Latest transfer",
                v: t.latestTx ? (
                  <a className="hover:underline" href={explorer.tx(chain, t.latestTx)} target="_blank" rel="noopener noreferrer">
                    {t.latestAt ? ago(t.latestAt) : "open"} ↗
                  </a>
                ) : (
                  "none"
                ),
              },
            ]}
          />
          <Note>Transfer events of the contract in the newest blocks of {EVM_CHAINS[chain].name}, read from a public node. They include trades, sends and pool moves.</Note>
        </>
      ) : (
        <Unavailable reason={activity.status === "ok" ? activity.data.notes.join(" ") || "Transfers could not be read." : activity.reason} />
      )}
    </Card>
  );
}

/** Overview panel for EVM reports: where the data came from and what is Solana-only. */
export function EvmSourcesPanel({ report }: { report: EvmReport }) {
  const c = report.sections.contract.status === "ok" ? report.sections.contract.data : null;
  const cfg = EVM_CHAINS[report.chain];
  // each chain lists the sources it can use; what no source covers shows as "not checked" in the cards
  const rows: [string, boolean | null][] = [
    ...(cfg.security.goplus ? [["GoPlus (owner powers, taxes, holders)", c ? c.sources.goplus : false] as [string, boolean]] : []),
    ...(cfg.blockscoutApi
      ? [
          [`${cfg.explorer.name} (verified code, holders, creator)`, c ? !!c.sources.pulsescan : false] as [string, boolean],
          ["Owner powers, read by SKEPTIC from the code", c ? c.powersFrom === "code" : false] as [string, boolean],
        ]
      : []),
    ...(cfg.readsFromNode
      ? [
          ["Holders, from Transfer logs on a public node", report.sections.holders.status === "ok"] as [string, boolean],
          ["Owner powers, read by SKEPTIC (Sourcify or bytecode)", c ? c.powersFrom === "code" || c.powersFrom === "bytecode" : false] as [string, boolean],
        ]
      : []),
    cfg.security.honeypotIs
      ? ["honeypot.is (sell simulation)", c ? c.sources.honeypotIs : false]
      : [`Trade simulation by SKEPTIC (${cfg.uniswap ? "v2, v3 and v4 pools" : "v2 pools"})`, c ? !!c.sources.simulation : false],
    // Etherscan's free plan does not cover the chains added with Uniswap's router (Robinhood Chain)
    ...(cfg.security.goplus && !cfg.uniswap ? [["Etherscan (source, creation)", c ? c.sources.etherscan : false] as [string, boolean]] : []),
    ["DexScreener (pools, trades)", report.sections.liquidity.status === "ok"],
  ];
  return (
    <Panel title="Sources" icon={ICON.graph}>
      <ul className="flex flex-col gap-1.5 text-[0.8rem]">
        {rows.map(([label, ok]) => (
          <li key={label} className="flex items-center justify-between gap-3">
            <span className="text-muted">{label}</span>
            <b className="font-mono font-medium" style={{ color: ok ? "var(--risk-low)" : "var(--faint)" }}>
              {ok ? "read" : "not read"}
            </b>
          </li>
        ))}
      </ul>
      <p className="mt-2.5 font-sans text-[0.72rem] text-faint">Dev DNA, Shadow Holders, Case Files and Watchlist are Solana-only for now.</p>
    </Panel>
  );
}

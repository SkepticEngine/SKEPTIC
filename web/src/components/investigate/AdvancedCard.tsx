import type { InvestigationReport } from "@/lib/investigate/types";
import { num, utc } from "./format";
import { Card, KV, Unavailable } from "./ui";

/** What an Advanced Investigation read beyond the basic report: the full holder count. */
export function AdvancedCard({ report, span = 12 }: { report: InvestigationReport; span?: 6 | 12 }) {
  const a = report.advanced;
  if (!a) return null;
  const hc = a.holderCount;
  return (
    <Card
      span={span}
      title={
        <>
          Advanced Investigation <span className="ml-1 rounded border border-accent/40 px-1.5 py-px font-mono text-[0.625rem] text-accent">PAID</span>
        </>
      }
    >
      {hc.status === "ok" ? (
        <KV
          rows={[
            {
              k: "Total holders",
              v: hc.data.lowerBound ? `at least ${num(hc.data.count)}` : num(hc.data.count),
              title: `Counted ${utc(hc.data.countedAt)} from the token accounts on-chain`,
            },
            { k: "Counted", v: "Distinct wallets with a non-zero balance (pools and curves count as holders)" },
            { k: "Deployer search depth", v: `${num(a.deployerPages * 1000)} signatures` },
          ]}
        />
      ) : (
        <Unavailable reason={hc.reason} title="Holder count not available" />
      )}
    </Card>
  );
}

/** A small "paid" marker next to an upgraded result. */
export function PaidNote({ what, price }: { what: string; price?: number }) {
  return (
    <span className="font-mono text-[0.6875rem] text-faint">
      {what} shown{price !== undefined ? ` · charged ${price} SC` : ""}
    </span>
  );
}

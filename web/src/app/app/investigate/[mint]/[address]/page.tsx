import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EvmInvestigateReport } from "@/components/investigate/EvmInvestigateReport";
import { EVM_CHAINS, isEvmChain } from "@/lib/chains";

/*
 * /app/investigate/<chain>/<address>: the report of an EVM token (base, bsc, ethereum).
 * The first segment is the chain here and a Solana mint in /app/investigate/<mint>; a chain
 * name is never a valid mint, so the two report URLs cannot clash. Whether EVM is switched
 * on is decided by the API, which answers `feature_disabled` while it is off.
 */

export async function generateMetadata({ params }: PageProps<"/app/investigate/[mint]/[address]">) {
  const { mint: chain, address } = await params;
  return { title: `Investigate ${address.slice(0, 6)}…${address.slice(-4)}${isEvmChain(chain) ? ` on ${EVM_CHAINS[chain].name}` : ""}` };
}

export default function EvmReportPage({ params }: PageProps<"/app/investigate/[mint]/[address]">) {
  return (
    <Suspense fallback={<p className="font-mono text-[0.75rem] text-faint">Loading…</p>}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: { params: PageProps<"/app/investigate/[mint]/[address]">["params"] }) {
  const { mint: chain, address } = await params;
  const a = decodeURIComponent(address).trim().toLowerCase();
  if (!isEvmChain(chain) || !/^0x[0-9a-f]{40}$/.test(a)) notFound();
  return <EvmInvestigateReport key={`${chain}:${a}`} chain={chain} address={a} />;
}

/**
 * Blockscout API v2 (PulseScan on PulseChain): free, no key. Token facts, the largest
 * holders, verified source and ABI, and contract creation. Errors carry safe messages only.
 */
import { EVM_CHAINS, type EvmChainId } from "../../chains";
import { getJson, SourceError } from "./sources";

export type BsToken = { name: string | null; symbol: string | null; decimals: number | null; totalSupply: bigint | null; holders: number | null };
export type BsHolder = { address: string; isContract: boolean; name: string | null; tags: string[]; value: bigint };
export type AbiItem = { type?: string; name?: string; stateMutability?: string; constant?: boolean; inputs?: { type?: string; name?: string }[] };
export type BsContract = { verified: boolean; name: string | null; abi: AbiItem[]; source: string };
export type BsAddress = { creator: string | null; creationTx: string | null; implementation: string | null; isContract: boolean };

function api(chain: EvmChainId): string {
  const base = EVM_CHAINS[chain].blockscoutApi;
  if (!base) throw new SourceError(`No free explorer API is used for ${EVM_CHAINS[chain].name}.`);
  return base;
}
const label = (chain: EvmChainId) => EVM_CHAINS[chain].explorer.name;
const big = (v: unknown) => {
  try {
    return typeof v === "string" && /^\d+$/.test(v) ? BigInt(v) : null;
  } catch {
    return null;
  }
};

export async function bsToken(chain: EvmChainId, address: string): Promise<BsToken> {
  const r = await getJson<{ name?: string; symbol?: string; decimals?: string; total_supply?: string; holders?: string; holders_count?: string }>(
    label(chain),
    `${api(chain)}/tokens/${address}`,
  );
  const holders = Number(r.holders ?? r.holders_count);
  return {
    name: r.name ?? null,
    symbol: r.symbol ?? null,
    decimals: r.decimals && /^\d+$/.test(r.decimals) ? Number(r.decimals) : null,
    totalSupply: big(r.total_supply),
    holders: Number.isFinite(holders) && holders > 0 ? holders : null,
  };
}

type RawHolder = { address?: { hash?: string; is_contract?: boolean; name?: string | null; public_tags?: { label?: string; display_name?: string }[] }; value?: string };

/** The largest holders (the first page, 50 on Blockscout), biggest first. */
export async function bsHolders(chain: EvmChainId, address: string): Promise<BsHolder[]> {
  const r = await getJson<{ items?: RawHolder[] }>(label(chain), `${api(chain)}/tokens/${address}/holders`);
  return (r.items ?? [])
    .filter((h) => h.address?.hash)
    .map((h) => ({
      address: h.address!.hash!.toLowerCase(),
      isContract: h.address!.is_contract === true,
      name: h.address!.name ?? null,
      tags: (h.address!.public_tags ?? []).map((t) => t.display_name ?? t.label ?? "").filter(Boolean),
      value: big(h.value) ?? BigInt(0),
    }));
}

export async function bsContract(chain: EvmChainId, address: string): Promise<BsContract> {
  let r: { is_verified?: boolean; name?: string; abi?: AbiItem[]; source_code?: string; additional_sources?: { source_code?: string }[] };
  try {
    r = await getJson(label(chain), `${api(chain)}/smart-contracts/${address}`);
  } catch (e) {
    // an unverified contract answers 404 on some Blockscout versions
    if (e instanceof SourceError && /HTTP 404/.test(e.message)) return { verified: false, name: null, abi: [], source: "" };
    throw e;
  }
  const verified = r.is_verified === true;
  return {
    verified,
    name: r.name ?? null,
    abi: verified && Array.isArray(r.abi) ? r.abi : [],
    source: verified ? [r.source_code ?? "", ...(r.additional_sources ?? []).map((s) => s.source_code ?? "")].join("\n") : "",
  };
}

export async function bsAddress(chain: EvmChainId, address: string): Promise<BsAddress> {
  const r = await getJson<{ creator_address_hash?: string | null; creation_tx_hash?: string | null; implementation_address?: string | null; is_contract?: boolean }>(
    label(chain),
    `${api(chain)}/addresses/${address}`,
  );
  return {
    creator: r.creator_address_hash?.toLowerCase() ?? null,
    creationTx: r.creation_tx_hash ?? null,
    implementation: r.implementation_address?.toLowerCase() ?? null,
    isContract: r.is_contract === true,
  };
}

export async function bsTx(chain: EvmChainId, hash: string): Promise<{ timestamp: number | null; block: number | null }> {
  const r = await getJson<{ timestamp?: string; block?: number; block_number?: number }>(label(chain), `${api(chain)}/transactions/${hash}`);
  const t = r.timestamp ? Date.parse(r.timestamp) : NaN;
  return { timestamp: Number.isFinite(t) ? Math.floor(t / 1000) : null, block: r.block ?? r.block_number ?? null };
}

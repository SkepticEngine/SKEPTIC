/** A report from either engine (Solana or EVM). Safe to import in the browser. */
import { EVM_CHAINS, isEvmChain } from "../chains";
import type { EvmReport } from "./evm/types";
import type { InvestigationReport } from "./types";

export type AnyReport = InvestigationReport | EvmReport;

export const isEvmReport = (r: AnyReport): r is EvmReport => "chain" in r && isEvmChain((r as EvmReport).chain);

/** The token ref: the mint on Solana, "<chain>:<address>" on an EVM chain. */
export const refOf = (r: AnyReport) => (isEvmReport(r) ? r.ref : r.mint);

export const chainName = (r: AnyReport) => (isEvmReport(r) ? EVM_CHAINS[r.chain].name : "Solana");

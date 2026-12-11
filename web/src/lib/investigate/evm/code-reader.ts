/**
 * Owner powers read by SKEPTIC itself, for chains no security service covers (PulseChain):
 * the functions in the contract's verified ABI (from the explorer) and a few on-chain reads
 * (owner, proxy slot). A function's name says what it is meant to do, not what it does, so
 * the result is "this function exists", the same level as GoPlus's static flags; unverified
 * code cannot be read this way and is reported as not checked.
 */
import { BURN_ADDRESSES, type EvmChainId } from "../../chains";
import type { AbiItem, BsContract } from "./blockscout";
import { rpc } from "./sources";

/** EIP-1967 implementation slot, keccak256("eip1967.proxy.implementation") - 1. */
const IMPLEMENTATION_SLOT = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
/** EIP-1967 beacon slot. */
const BEACON_SLOT = "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582cfb5ab3e1";

const SEL = { owner: "0x8da5cb5b", getOwner: "0x893d20e8" };

export type CodePowers = {
  mint: boolean;
  pause: boolean;
  blacklist: boolean;
  whitelist: boolean;
  setTaxes: boolean;
  antiWhaleModifiable: boolean;
  tradingCooldown: boolean;
  selfDestruct: boolean;
  /** Role-based access (grantRole…): powers may sit with role holders, not an owner. */
  roles: boolean;
};

/** Functions that change state, by name (lowercase), with their input types. */
function writeFunctions(abi: AbiItem[]): { name: string; inputs: string[] }[] {
  return abi
    .filter((i) => i.type === "function" && i.name && !["view", "pure"].includes(i.stateMutability ?? "") && i.constant !== true)
    .map((i) => ({ name: i.name!.toLowerCase(), inputs: (i.inputs ?? []).map((x) => x.type ?? "") }));
}

const has = (fns: { name: string; inputs: string[] }[], re: RegExp, test: (inputs: string[]) => boolean = () => true) => fns.some((f) => re.test(f.name) && test(f.inputs));
const takesNumber = (inputs: string[]) => inputs.some((t) => /^u?int/.test(t));
const takesAddress = (inputs: string[]) => inputs.some((t) => /^address/.test(t));

/** Owner powers found in a verified ABI (and its source, for selfdestruct). */
export function powersFromAbi(contract: BsContract): CodePowers {
  const fns = writeFunctions(contract.abi);
  return {
    mint: has(fns, /^(mint|mintto|minttokens|issue|_mint)$/),
    pause: has(fns, /^(pause|setpaused|setpause|togglepause|pausetrading|stoptrading|halttrading|settradingenabled|settradingstatus|settradingopen|freeze|freezeall)$/, (inputs) => !takesAddress(inputs)),
    blacklist: has(fns, /black ?list|blocklist|denylist|^(setbot|setbots|addbot|addbots|blockbot|blockbots|setsniper|setsnipers|blockwallet|blockaddress|freezeaccount|freezewallet)$/, takesAddress),
    whitelist: has(fns, /white ?list|allowlist|^(excludefrom|includein|setexclude|setisexcluded|setexempt|setfeeexempt|settxlimitexempt)/, takesAddress),
    setTaxes: has(fns, /(fee|tax)/, (inputs) => takesNumber(inputs) && !inputs.every((t) => /^address/.test(t))),
    antiWhaleModifiable: has(fns, /^(setmax|updatemax|setmaxtx|setmaxwallet|setmaxbuy|setmaxsell|changemax|setlimits|removelimits)/),
    tradingCooldown: has(fns, /cooldown/),
    selfDestruct: /\bselfdestruct\s*\(|\bsuicide\s*\(/.test(contract.source),
    roles: has(fns, /^(grantrole|revokerole)$/),
  };
}

const addressIn = (hex: string | null | undefined) => (hex && /^0x[0-9a-fA-F]{64}$/.test(hex) ? `0x${hex.slice(-40)}`.toLowerCase() : null);

/** The owner() (or getOwner()) of a contract; null when it has neither. */
export async function readOwner(chain: EvmChainId, address: string): Promise<{ address: string | null; renounced: boolean | null }> {
  for (const data of [SEL.owner, SEL.getOwner]) {
    const r = await rpc<string>(chain, "eth_call", [{ to: address, data }, "latest"]).catch(() => null);
    const owner = addressIn(r);
    if (owner) return { address: owner, renounced: BURN_ADDRESSES.has(owner) };
  }
  return { address: null, renounced: null };
}

/** The implementation behind an EIP-1967 proxy (or beacon); null when it is not one. */
export async function readProxy(chain: EvmChainId, address: string): Promise<{ isProxy: boolean; implementation: string | null }> {
  const [impl, beacon] = await Promise.all([
    rpc<string>(chain, "eth_getStorageAt", [address, IMPLEMENTATION_SLOT, "latest"]).catch(() => null),
    rpc<string>(chain, "eth_getStorageAt", [address, BEACON_SLOT, "latest"]).catch(() => null),
  ]);
  const i = addressIn(impl);
  const b = addressIn(beacon);
  const zero = "0x0000000000000000000000000000000000000000";
  if (i && i !== zero) return { isProxy: true, implementation: i };
  if (b && b !== zero) return { isProxy: true, implementation: null };
  return { isProxy: false, implementation: null };
}

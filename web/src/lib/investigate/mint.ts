/** Mint account: supply, authorities and Token-2022 extensions. */
import { rpc } from "./rpc";
import type { MintData, TokenProgram } from "./types";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export class NotAMintError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotAMintError";
  }
}

type ParsedExtension = { extension: string; state?: Record<string, unknown> };

type ParsedMintInfo = {
  decimals: number;
  supply: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  isInitialized: boolean;
  extensions?: ParsedExtension[];
};

type AccountInfoResult = {
  value: null | {
    owner: string;
    data: { program: string; parsed?: { type: string; info: ParsedMintInfo } } | [string, string];
  };
};

const str = (v: unknown): string | null => (typeof v === "string" && v.length > 0 ? v : null);

export async function fetchMint(mint: string): Promise<MintData> {
  const res = await rpc<AccountInfoResult>("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
  const acc = res.value;
  if (!acc) throw new NotAMintError("No account exists at this address on Solana mainnet.");

  const program: TokenProgram | null =
    acc.owner === TOKEN_PROGRAM ? "spl-token" : acc.owner === TOKEN_2022_PROGRAM ? "token-2022" : null;
  const parsed = !Array.isArray(acc.data) ? acc.data.parsed : undefined;
  if (!program || parsed?.type !== "mint") {
    throw new NotAMintError("This address is not a token mint. Paste the token's contract (mint) address.");
  }

  const info = parsed.info;
  const ext = new Map<string, Record<string, unknown>>();
  for (const e of info.extensions ?? []) ext.set(e.extension, e.state ?? {});

  const fee = ext.get("transferFeeConfig");
  const newerFee = fee?.newerTransferFee as { transferFeeBasisPoints?: number } | undefined;
  const md = ext.get("tokenMetadata");

  const supplyRaw = BigInt(info.supply);
  const supply = Number(supplyRaw) / 10 ** info.decimals;

  return {
    program,
    decimals: info.decimals,
    supplyRaw: info.supply,
    supply,
    mintAuthority: str(info.mintAuthority),
    freezeAuthority: str(info.freezeAuthority),
    extensions: {
      permanentDelegate: str(ext.get("permanentDelegate")?.delegate),
      transferHookProgram: str(ext.get("transferHook")?.programId),
      transferFeeBps: typeof newerFee?.transferFeeBasisPoints === "number" ? newerFee.transferFeeBasisPoints : null,
      transferFeeAuthority: str(fee?.transferFeeConfigAuthority),
      defaultFrozen: ext.get("defaultAccountState")?.accountState === "frozen",
      nonTransferable: ext.has("nonTransferable"),
      mintCloseAuthority: str(ext.get("mintCloseAuthority")?.closeAuthority),
      pausableAuthority: str(ext.get("pausableConfig")?.authority),
      paused: ext.get("pausableConfig")?.paused === true,
      confidentialTransfers: ext.has("confidentialTransferMint"),
      names: [...ext.keys()],
    },
    embeddedMetadata: md
      ? {
          name: String(md.name ?? "").trim(),
          symbol: String(md.symbol ?? "").trim(),
          uri: String(md.uri ?? "").trim(),
          updateAuthority: str(md.updateAuthority),
        }
      : null,
  };
}

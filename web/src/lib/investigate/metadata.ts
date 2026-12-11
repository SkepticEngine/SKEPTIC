/** Token name/symbol/uri from Metaplex Token Metadata (or Token-2022 embedded metadata). */
import { PublicKey } from "@solana/web3.js";
import { rpc } from "./rpc";
import type { MetadataData, MintData } from "./types";

const METADATA_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

export function metadataAddress(mint: string): string {
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METADATA_PROGRAM.toBuffer(), new PublicKey(mint).toBuffer()],
    METADATA_PROGRAM,
  );
  return pda.toBase58();
}

/** Borsh reader for the Metaplex Metadata account (v1 layout, enough to reach isMutable). */
class Reader {
  private off = 0;
  constructor(private buf: Buffer) {}
  u8() {
    return this.buf.readUInt8(this.off++);
  }
  u16() {
    const v = this.buf.readUInt16LE(this.off);
    this.off += 2;
    return v;
  }
  u32() {
    const v = this.buf.readUInt32LE(this.off);
    this.off += 4;
    return v;
  }
  pubkey() {
    const k = new PublicKey(this.buf.subarray(this.off, this.off + 32)).toBase58();
    this.off += 32;
    return k;
  }
  string() {
    const len = this.u32();
    const s = this.buf.subarray(this.off, this.off + len).toString("utf8");
    this.off += len;
    return s.replace(/\0/g, "").trim();
  }
  skip(n: number) {
    this.off += n;
  }
}

function decodeMetaplex(data: Buffer) {
  const r = new Reader(data);
  r.u8(); // key
  const updateAuthority = r.pubkey();
  r.pubkey(); // mint
  const name = r.string();
  const symbol = r.string();
  const uri = r.string();
  r.u16(); // seller fee basis points
  if (r.u8() === 1) r.skip(r.u32() * 34); // creators: Vec<{ address, verified, share }>
  r.u8(); // primary sale happened
  const isMutable = r.u8() === 1;
  return { updateAuthority, name, symbol, uri, isMutable };
}

/** Returns null when the token has no on-chain metadata at all. */
export async function fetchMetadata(mint: string, mintData: MintData): Promise<MetadataData | null> {
  if (mintData.embeddedMetadata) {
    const m = mintData.embeddedMetadata;
    return {
      source: "token-2022",
      name: m.name,
      symbol: m.symbol,
      uri: m.uri || null,
      updateAuthority: m.updateAuthority,
      // Embedded metadata can be edited for as long as an update authority exists.
      isMutable: m.updateAuthority !== null,
    };
  }

  const res = await rpc<{ value: null | { data: [string, string] } }>("getAccountInfo", [
    metadataAddress(mint),
    { encoding: "base64" },
  ]);
  if (!res.value) return null;
  const m = decodeMetaplex(Buffer.from(res.value.data[0], "base64"));
  return { source: "metaplex", ...m, uri: m.uri || null };
}

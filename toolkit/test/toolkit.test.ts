import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHAINS,
  EVM_CHAIN_IDS,
  KNOWN_TOKENS,
  base58Decode,
  chainByChainId,
  keccak256,
  knownToken,
  knownTokenNote,
  parseAddress,
  parseTokenLink,
  toChecksumAddress,
  toHex,
} from "../src/index.ts";

test("keccak256 matches published test vectors", () => {
  assert.equal(toHex(keccak256("")), "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  assert.equal(toHex(keccak256("abc")), "4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  // the ERC-20 Transfer event topic
  assert.equal(toHex(keccak256("Transfer(address,address,uint256)")), "ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef");
});

test("keccak256 handles inputs at and across the 136-byte block edge", () => {
  for (const n of [135, 136, 137, 272]) {
    const out = keccak256(new Uint8Array(n).fill(0x61));
    assert.equal(out.length, 32);
  }
  assert.notEqual(toHex(keccak256("a".repeat(135))), toHex(keccak256("a".repeat(136))));
});

test("EIP-55 checksums match the examples in the EIP", () => {
  for (const a of [
    "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed",
    "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
    "0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB",
    "0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb",
  ]) {
    assert.equal(toChecksumAddress(a.toLowerCase()), a);
    assert.deepEqual(parseAddress(a), { kind: "evm", address: a.toLowerCase(), checksum: "valid" });
  }
  assert.throws(() => toChecksumAddress("0x1234"));
});

test("a mixed-case address with a wrong checksum is reported, one-case addresses are not checked", () => {
  // one letter's case flipped from the valid form
  assert.equal(parseAddress("0x5AAeb6053F3E94C9b9A09f33669435E7Ef1BeAed")?.kind, "evm");
  assert.equal((parseAddress("0x5AAeb6053F3E94C9b9A09f33669435E7Ef1BeAed") as { checksum: string }).checksum, "invalid");
  assert.equal((parseAddress("0xdac17f958d2ee523a2206206994597c13d831ec7") as { checksum: string }).checksum, "none");
  assert.equal((parseAddress("0XDAC17F958D2EE523A2206206994597C13D831EC7") as unknown), null);
});

test("Solana addresses must decode to 32 bytes", () => {
  assert.deepEqual(parseAddress("  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v "), {
    kind: "solana",
    address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  });
  assert.equal(base58Decode("11111111111111111111111111111111")?.length, 32); // the system program
  assert.equal(parseAddress("11111111111111111111111111111111")?.kind, "solana");
  // base58 has no checksum, so a typo can still decode to 32 bytes; length is what can be checked
  assert.equal(base58Decode("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wE")?.length, 24);
  assert.equal(parseAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wE"), null); // decodes to 24 bytes
  assert.equal(parseAddress(`${"z".repeat(44)}`), null); // decodes to more than 32 bytes
  assert.equal(parseAddress("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt10"), null); // "0" is not base58
  assert.equal(base58Decode("0OIl"), null);
  assert.equal(parseAddress("hello"), null);
});

test("chains: every EVM chain has a unique chain id and DexScreener segment", () => {
  const ids = EVM_CHAIN_IDS.map((c) => CHAINS[c].chainId);
  assert.equal(new Set(ids).size, ids.length);
  const segments = Object.values(CHAINS).map((c) => c.dexscreener);
  assert.equal(new Set(segments).size, segments.length);
  assert.equal(chainByChainId(99901)?.name, "Elysium");
  assert.equal(chainByChainId(12345), null);
});

test("known tokens: matched by chain and address, never by name", () => {
  assert.equal(knownToken("ethereum", "0xdAC17F958D2ee523a2206206994597C13D831ec7")?.by, "Tether");
  assert.equal(knownToken("ethereum", " 0xdac17f958d2ee523a2206206994597c13d831ec7 ")?.name, "USDT");
  // the same address on another chain is a different contract
  assert.equal(knownToken("base", "0xdac17f958d2ee523a2206206994597c13d831ec7"), null);
  // Solana addresses are case-sensitive
  assert.equal(knownToken("solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")?.name, "USDC");
  assert.equal(knownToken("solana", "epjfwdd5aufqssqem2qn1xzybapc8g4wegGkZwyTDt1v"), null);
  // a bridged token is not an issuer stablecoin
  const weth = knownToken("polygon", "0x7ceb23fd6bc0add59e62ac25578270cff1b9f619");
  assert.equal(weth?.kind, "bridged");
  assert.match(knownTokenNote(weth!), /^Bridged token: WETH, minted by the Polygon PoS bridge/);
  assert.match(knownTokenNote(knownToken("bsc", "0x55d398326f99059ff775485246999027b3197955")!), /^Issuer-controlled stablecoin/);
  // PEPE is on no list
  assert.equal(knownToken("ethereum", "0x6982508145454ce325ddbe47a25d4ec3d2311933"), null);
});

test("known tokens: every entry is a valid address for its chain and listed once", () => {
  const seen = new Set<string>();
  for (const t of KNOWN_TOKENS) {
    const parsed = parseAddress(t.address);
    assert.equal(parsed?.kind, t.chain === "solana" ? "solana" : "evm", `${t.chain} ${t.name}`);
    if (t.chain !== "solana") assert.equal(t.address, t.address.toLowerCase(), `${t.chain} ${t.name} should be lowercase`);
    const key = `${t.chain}:${t.address.toLowerCase()}`;
    assert.ok(!seen.has(key), `listed twice: ${key}`);
    seen.add(key);
  }
});

test("links: DexScreener and explorer pages give the chain and address", () => {
  assert.deepEqual(parseTokenLink("https://dexscreener.com/base/0x4ED4E862860bed51a9570b96d89aF5E1B0Efefed"), {
    chain: "base",
    id: "0x4ed4e862860bed51a9570b96d89af5e1b0efefed",
    via: "dexscreener",
  });
  assert.deepEqual(parseTokenLink("dexscreener.com/solana/EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), {
    chain: "solana",
    id: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    via: "dexscreener",
  });
  // a Uniswap v4 pool id is 64 hex characters
  const pool = `0x${"ab".repeat(32)}`;
  assert.equal(parseTokenLink(`https://dexscreener.com/elysium/${pool}`)?.id, pool);
  assert.deepEqual(parseTokenLink("https://www.bscscan.com/token/0x0E09FaBB73Bd3Ade0a17ECC321fD13a19e81cE82#balances"), {
    chain: "bsc",
    id: "0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82",
    via: "explorer",
  });
  // PulseScan served from IPFS keeps the route after "#"
  assert.equal(
    parseTokenLink("https://scan.mypinata.cloud/ipfs/bafy/#/token/0x95B303987A60C71504D99Aa1b13B4DA07b0790ab")?.chain,
    "pulsechain",
  );
  assert.deepEqual(parseTokenLink("https://solscan.io/token/Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"), {
    chain: "solana",
    id: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    via: "explorer",
  });
});

test("links: anything else gives null", () => {
  assert.equal(parseTokenLink("https://example.com/token/0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82"), null);
  assert.equal(parseTokenLink("https://dexscreener.com/unknownchain/0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82"), null);
  assert.equal(parseTokenLink("https://dexscreener.com/base/not-an-address"), null);
  assert.equal(parseTokenLink("https://etherscan.io/tx/0xabc"), null);
  assert.equal(parseTokenLink("not a url at all ::"), null);
});

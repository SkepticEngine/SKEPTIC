/** Unit checks for reading a token from a website link: node node_modules/tsx/dist/cli.mjs scripts/test-site-input.mts */
import assert from "node:assert/strict";
import { addressesInUrl, addressInLink, is32Bytes, siteName, socialHandles } from "../src/lib/investigate/from-website";
import { looksLikeUrl } from "../src/lib/investigate/site-input";

const JUP = "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN";
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log("ok", name); };

ok("website inputs", () => {
  for (const s of ["jup.ag", "https://jup.ag", "www.bonkcoin.com/", "app.example.xyz/path?x=1", "http://a.b:8080"]) assert.equal(looksLikeUrl(s), true, s);
});
ok("contract addresses are not websites", () => {
  for (const s of [JUP, "", "jup ag", "hello", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"]) assert.equal(looksLikeUrl(s), false, s);
});
ok("32-byte check", () => {
  assert.equal(is32Bytes(JUP), true);
  assert.equal(is32Bytes("So11111111111111111111111111111111111111112"), true);
  assert.equal(is32Bytes("11111111111111111111111111111111"), true);
  assert.equal(is32Bytes("abcdefghijkmnopqrstuvwxyzABCDEFGH"), false);
});
ok("token-page links", () => {
  assert.deepEqual(addressInLink(`https://pump.fun/coin/${JUP}`), { address: JUP, dexPair: false });
  assert.deepEqual(addressInLink(`https://dexscreener.com/solana/${JUP}`), { address: JUP, dexPair: true });
  assert.deepEqual(addressInLink(`https://birdeye.so/token/${JUP}?chain=solana`), { address: JUP, dexPair: false });
  assert.deepEqual(addressInLink(`https://solscan.io/token/${JUP}`), { address: JUP, dexPair: false });
  assert.deepEqual(addressInLink(`https://jup.ag/swap/SOL-${JUP}`), { address: JUP, dexPair: false });
  assert.deepEqual(addressInLink(`https://raydium.io/swap/?outputMint=${JUP}`), { address: JUP, dexPair: false });
  assert.equal(addressInLink("https://x.com/jup"), null);
  assert.equal(addressInLink("https://pump.fun/board"), null);
});
ok("site name used to search DexScreener", () => {
  assert.equal(siteName("nine2five.studio"), "nine2five");
  assert.equal(siteName("app.marinade.finance"), "marinade");
  assert.equal(siteName("jup.ag"), "jup");
  assert.equal(siteName("my-coin.xyz"), "mycoin");
});

ok("X and Telegram names a site links to (extra DexScreener searches)", () => {
  assert.deepEqual(
    socialHandles([
      "https://x.com/evrynth",
      "https://twitter.com/Evrynth/status/1",
      "https://t.me/evrynth_privacy",
      "https://x.com/intent/tweet?text=hi",
      "https://t.me/joinchat/abc",
      "https://x.com/ab",
      "https://github.com/everynth",
      "not a url",
    ]),
    ["evrynth", "evrynth_privacy"],
  );
});
ok("addresses inside any token-page link (path and query)", () => {
  const EVY = "9m5hwLG4brTyZkEhtKvkzgFAbA7YxVvwPY1XuSpupump";
  const POOL = "C1MgLojNLWBKADvu9BHdtgzz1oZX4dZ5zGdGcgvvW8Wz";
  const of = (u: string) => addressesInUrl(new URL(u));
  assert.deepEqual(of(`https://gmgn.ai/sol/token/abcd_${EVY}`), [EVY]);
  assert.deepEqual(of(`https://neo.bullx.io/terminal?chainId=1399811149&address=${EVY}`), [EVY]);
  assert.deepEqual(of(`https://axiom.trade/meme/${POOL}`), [POOL]);
  assert.deepEqual(of(`https://www.geckoterminal.com/solana/pools/${POOL}`), [POOL]);
  assert.deepEqual(of(`https://jup.ag/swap/SOL-${JUP}`), [JUP]);
  assert.deepEqual(of("https://dexscreener.com/solana"), []);
  assert.deepEqual(of("https://pump.fun/board"), []);
});
console.log(`${n} groups passed`);

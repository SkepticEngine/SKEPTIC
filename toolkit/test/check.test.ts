import { test } from "node:test";
import assert from "node:assert/strict";
import { describe } from "../bin/check.ts";

test("check: a bare EVM address is looked up on every chain", () => {
  const lines = describe("0x55d398326f99059ff775485246999027b3197955");
  assert.ok(lines.some((l) => l.startsWith("BNB Chain: Issuer-controlled stablecoin: Binance-Peg USDT")));
});

test("check: a link limits the lookup to its chain", () => {
  // USDT's Ethereum address on Base is a different contract
  const lines = describe("https://basescan.org/token/0xdac17f958d2ee523a2206206994597c13d831ec7");
  assert.equal(lines[0], "Link: Base, via Basescan");
  assert.ok(lines.some((l) => l.startsWith("Not on the issuer or bridged token list")));
});

test("check: a wrong checksum is called out", () => {
  const lines = describe("0xDAc17F958D2ee523a2206206994597C13D831ec7");
  assert.ok(lines.some((l) => l.startsWith("WARNING")));
});

test("check: anything else is refused with one line", () => {
  assert.equal(describe("  hello ").length, 1);
});

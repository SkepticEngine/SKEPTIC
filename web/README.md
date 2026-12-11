# SKEPTIC web application

The source of [useskeptic.com](https://useskeptic.com): pages, API routes and server code. It is built with Next.js (App Router), React, Tailwind CSS and Drizzle (PostgreSQL), in TypeScript.

| Folder | What is in it |
|---|---|
| `src/app/` | Pages: Home, Discover, Investigate (Solana and EVM), Verify, Watchlist, Case Files, Membership, and the info pages |
| `src/app/api/` | The API routes behind those pages |
| `src/components/` | The interface: the Investigate report, Verify cards, the Discover feed, saved items, sign-in, plans and credits, the prologue |
| `src/lib/investigate/` | Data readers for Investigate: Solana RPC, mint and metadata accounts, holders, DexScreener and GeckoTerminal markets, pump.fun curves, deployer, website-to-token lookup, and the EVM sources (security services, Blockscout, public nodes, buy and sell simulation) |
| `src/lib/utility/` | Verify (Proof of Utility): website, GitHub and on-chain checks, the Live Test sandbox, and `http.ts`, the fetcher that refuses private addresses and connects only to the address it checked |
| `src/lib/auth/` | Sign-In With Solana: signed nonces, ed25519 signature check, HMAC session tokens |
| `src/lib/payments/`, `credits/`, `usage/`, `access/` | Credit packages paid in USDC (credited only after the transfer is read back on-chain), the credit ledger and the daily allowances |
| `src/lib/discover/` | The Discover feed |
| `src/lib/bot/` | The X and Telegram bots (@AskSkeptic, @AskSkepticBot): reading mentions, finding the token, formatting the reply |
| `src/lib/guard/`, `features.ts` | Rate limits, the audit log and feature switches |
| `src/lib/db/`, `drizzle/` | Database schema and migrations |
| `scripts/` | Tests that run without the private parts |

## What is not here

Three parts stay private, and imports of them will not resolve:
- **The risk engine**: how findings are drawn from the data, the risk score and its thresholds, and the AI summary (`src/lib/investigate/` `index.ts`, `findings.ts`, `score.ts`, `concentration.ts`, `summary.ts`, `evm/index.ts`, `evm/findings.ts`).
- **Dev DNA** and **Shadow Holders** analysis (`src/lib/dev-dna/`, `src/lib/shadow-holders/`).
- **Operations**: the bot runners, the evaluation scripts and the tests that need the engine or a live database.

So this folder does not build or run on its own. It is published so you can read how SKEPTIC collects its data, how sign-in and payments are checked, and how reports are presented.

## Tests

```sh
cd web
npm ci
npm test               # safe fetching (no DNS rebinding) and reading a token from a website link
npm run test:livetest  # the Live Test reply checks, against local fake chat pages (needs: npx playwright install chromium)
```

`.env.example` lists the settings the bots read. Every secret comes from the environment; none is in the code.

## Principles you can check in this code

- **No verdicts.** The interface never calls a token safe or a scam. Levels read "DETECTED RISK", and links between wallets are tagged POTENTIAL.
- **Evidence links.** Findings link to the transaction, account or page they came from.
- **Missing data stays missing.** A section that could not be read shows as not available or "not checked", never as a pass.

## License

© 2026 SKEPTIC. All rights reserved. This folder is published to be read and reviewed. It is not licensed for reuse. Only [toolkit/](../toolkit/) is MIT licensed.

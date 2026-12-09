# SKEPTIC web interface

The source of the pages and components you see on [useskeptic.com](https://useskeptic.com). It is built with Next.js (App Router), React and Tailwind CSS, in TypeScript.

| Folder | What is in it |
|---|---|
| `src/app/` | Pages: Home, Discover, Investigate (Solana and EVM), Verify, Watchlist, Case Files, Membership, and the info pages (FAQ, Tools, Roadmap, Tokenomics, Terms, Privacy) |
| `src/components/investigate/` | The Investigate report: overview, risk breakdown, the six sections, EVM sections, Dev DNA and Shadow Holders panels |
| `src/components/utility/` | Verify (Proof of Utility): the check form and the proof cards |
| `src/components/discover/` | The Discover feed |
| `src/components/saved/` | Watchlist, Case Files and save actions |
| `src/components/access/`, `src/components/app/` | Wallet sign-in, plans and credits, page layout |
| `src/components/prologue/` | The landing prologue |

## What is not here

Imports from `@/lib/…` point to SKEPTIC's private code:
- the risk engine and its thresholds,
- data collection,
- Dev DNA and Shadow Holders analysis,
- sign-in, payments and storage.

The server API routes are private too. This folder does not build on its own. It is published so you can read how reports are presented and check that the interface shows what the [docs](../docs/) describe.

The parts of the private code that are safe to share live in [toolkit/](../toolkit/), which runs and is tested on its own.

## Principles you can check in this code

- **No verdicts.** The interface never calls a token safe or a scam. Levels read "DETECTED RISK", and links between wallets are tagged POTENTIAL.
- **Evidence links.** Findings link to the transaction, account or page they came from.
- **Missing data stays missing.** A section that could not be read shows as not available or "not checked", never as a pass.

## License

© 2026 SKEPTIC. All rights reserved. This folder is published to be read and reviewed. It is not licensed for reuse. Only [toolkit/](../toolkit/) is MIT licensed.

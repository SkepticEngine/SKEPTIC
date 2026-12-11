<p align="center">
  <img src="assets/skeptic-mark.jpg" alt="SKEPTIC logo" width="96">
</p>

<h1 align="center">SKEPTIC</h1>

<p align="center"><strong>The Intelligence Layer for Crypto.</strong></p>

<p align="center">
  <a href="https://useskeptic.com">Website</a> ·
  <a href="https://x.com/SkepticEngine">X</a> ·
  <a href="docs/investigate.md">How it works</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>

![SKEPTIC home](assets/home.jpg)

SKEPTIC is a research platform for crypto tokens on Solana and seven EVM chains: Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain and Elysium. Paste a contract address, a DexScreener link or the project's website and see who controls the token, who holds it, who created it, and whether the product behind it can be found. Findings link to the transaction, account or page they came from, so you can check them yourself.

> **This repository holds the documentation, the [web application](web/) source and the open [toolkit](toolkit/).** Only the risk engine (how findings and the risk score are drawn from the data), Dev DNA and Shadow Holders analysis stay private. Use this repository to learn how SKEPTIC works, read how data is collected and reports are presented, check addresses yourself and report wrong results.

## What it does

| Tool | Question it answers | Details |
|---|---|---|
| **Discover** | Which new tokens are worth a closer look? | [docs/discover.md](docs/discover.md) |
| **Investigate** | What can this token do to its holders, and who is behind it? | [docs/investigate.md](docs/investigate.md), [EVM chains](docs/evm-chains.md) |
| **Verify** (Proof of Utility) | Does the product behind the token exist? | [docs/verify.md](docs/verify.md) |
| **Watchlist** and **Case Files** | How do I keep track of what I found? | Sign in with a wallet to save tokens and reports |

![An Investigate report](assets/investigate.png)

## Try it

1. Open [useskeptic.com](https://useskeptic.com) and choose **Investigate**.
2. Paste a token contract address, a DexScreener or explorer link, or the project's website.
3. Read the findings and open the evidence behind them.

The free tier includes 3 basic scans per day and 1 utility check per month. Neither needs a wallet or an account.

## What we promise about results

- **Evidence over opinion.** SKEPTIC reports what can be observed, such as "Mint authority revoked" or "Top 10 wallets hold 41% of supply".
- **No absolute verdicts.** SKEPTIC never calls a token safe or a scam. **A low detected risk does not mean a token is safe.**
- **Potential means potential.** Links between wallets are labelled POTENTIAL. They are not proof of common ownership.
- **Missing data is shown as missing.** A check that could not run is marked as such, never filled with a guess.

Read [Risk levels](docs/risk-levels.md) and [Limitations](docs/limitations.md) before you rely on a report.

## Toolkit

[toolkit/](toolkit/) is open source (MIT) and has no dependencies. It checks Solana and EVM addresses, including EIP-55 checksums. It reads the chain and address out of DexScreener and explorer links. It also lists the stablecoins and bridged tokens whose minting powers exist by design.

```sh
cd toolkit
node bin/check.ts 0xdAC17F958D2ee523a2206206994597C13D831ec7
```

## Your wallet

Signing in only asks you to sign a text message that proves you own the address. It is not a transaction, costs no fee and moves no funds. SKEPTIC never asks for a private key or seed phrase.

## SKPT

**The SKPT token has not launched, and no contract address has been published.** Until an address appears on [useskeptic.com](https://useskeptic.com/tokenomics), any token using the SKPT name is not ours.

## Found a wrong result?

[Open an issue](../../issues/new/choose) with the token address and what you expected to see. Corrections are welcome, especially with a link to on-chain evidence. For security problems, follow [SECURITY.md](SECURITY.md) instead.

---

SKEPTIC provides research tools, not financial advice or investment signals. Crypto assets are volatile and you can lose money.

© 2026 SKEPTIC. All rights reserved.

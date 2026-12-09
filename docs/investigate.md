# Investigate

Paste a token and SKEPTIC builds a report from live on-chain and market data, usually in a few seconds. This page describes Solana. For Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain and Elysium, see [Investigate on EVM chains](evm-chains.md).

## What you can paste

| Input | What happens |
|---|---|
| A contract address | The report opens directly |
| A DexScreener or block explorer link | The token is read from the link. A link to a pool is resolved to its token |
| The project's website | The page is read only to find the token's contract address. This is not a [Verify](verify.md) check |
| The project's X or Telegram link | Tokens that list that account are looked up |

When a website shows no contract address, SKEPTIC looks for tokens whose DexScreener profile lists that website. A token that only shares the site's name is marked as such, because a matching name does not prove the token belongs to the project. When several tokens are found, you choose which one to investigate.

## What is checked

| Section | What it looks at |
|---|---|
| **Contract** | Who can mint more tokens or freeze accounts, and Token-2022 features such as transfer fees or a permanent delegate |
| **Metadata** | Whether the token's name, symbol and image can still be changed |
| **Holders** | How much the largest wallets hold. Pools, vaults and bonding curves are counted separately from personal wallets |
| **Liquidity** | DEX pools, price, market cap and volume, plus the pump.fun bonding curve when there is one |
| **Developer** | The wallet that created the token, when it did so, and other tokens it launched |
| **Activity** | Recent trades and recent transactions on the token |

A report that could not read a section says so and shows how many of the six sections were covered.

### Prices and fake pools

Anyone can open a pool with a made-up price. A single pool like that can make a token look thousands of times larger than it is. SKEPTIC takes the market price from where the token really trades, leaves out pools priced far away from it, and tells you when it did.

## Dev DNA

*A new token doesn't always mean a new developer.*

Dev DNA reads the creator's wallet history and lists other tokens it created, when it created them, and where its SOL came from. Launching many tokens in a short time, or reusing the same symbol, raises the detected risk.

For wallets with a long history, only part of it is read. The report states which part.

## Shadow Holders

Shadow Holders looks past the number of holders to the wallets themselves. For the largest personal wallets it checks:

- whether they received their first SOL from the same address
- whether they were funded by the token's creator
- whether they sent SOL or tokens to each other, or signed the same transaction

Wallets funded by a known exchange are not grouped together, because thousands of unrelated people share those addresses.

Every relationship is labelled **POTENTIAL**. It is a pattern worth checking, not proof that one person owns the wallets.

## The AI summary

The short text at the top is written by an AI model that receives only the report's own findings. It is rejected if it contains a number that is not in the findings, or words such as "safe" or "scam". The AI does not set the risk level.

## Public scan history

Free scans appear under "Recently investigated by free users" with the token and its result. The list never shows who ran the scan.

See also: [Risk levels](risk-levels.md) · [Limitations](limitations.md)

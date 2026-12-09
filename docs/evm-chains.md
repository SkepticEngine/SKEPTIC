# Investigate on EVM chains

Besides Solana, Investigate reads tokens on seven EVM chains:

| Chain | Native coin | Token standard |
|---|---|---|
| Base | ETH | ERC-20 |
| BNB Chain | BNB | BEP-20 |
| Ethereum | ETH | ERC-20 |
| Polygon | POL | ERC-20 |
| PulseChain | PLS | PRC-20 |
| Robinhood Chain | ETH | ERC-20 |
| Elysium | HYPE | ERC-20 |

Paste a `0x…` address, a DexScreener link or a block explorer link. The same address can exist on several chains as different contracts. When it does, SKEPTIC asks which chain you mean instead of guessing.

## What is checked

The report has the same six sections as on Solana, adapted to how EVM tokens work:

| Section | What it looks at |
|---|---|
| **Contract** | Whether the source code is verified, whether the owner can mint, pause, blacklist or change taxes, and whether the contract is an upgradeable proxy |
| **Trading** | Buy and sell taxes, and a trade simulation that tries a small buy and sell to see if selling works |
| **Holders** | How much the largest addresses hold. On EVM chains this share includes pools, lockers and other contracts |
| **Liquidity** | DEX pools, price, market cap and volume, and whether LP tokens are locked or burned where that can be read |
| **Developer** | The address that created the contract and when |
| **Activity** | Recent trades |

Each card says which source read it. A check that no source covers on a chain is shown as **not checked**, never as a pass.

## Coverage differs by chain

Not every chain is covered by the same outside services. Where a service is missing, SKEPTIC reads the chain itself: it replays transfers to count holders, reads verified source code where it is published, and runs its own trade simulation. On chains with no usable explorer API, some facts, such as the creation date, can be missing. The report then says so.

## Stablecoins and bridged tokens

A regulated stablecoin such as USDC lets its issuer mint and freeze tokens. A bridged token, such as WETH on Polygon, is minted by its bridge. SKEPTIC reports those powers like on any other token, so these tokens can reach **HIGH DETECTED RISK**. The report adds one line that says why the powers exist. **That line never lowers the level.**

Tokens are recognised by chain and contract address only, never by name, so a copycat called "USDT" gets no such line. The list is public in [toolkit/src/known-tokens.ts](../toolkit/src/known-tokens.ts).

## Limits

- **A simulation shows today's rules.** An owner who can change taxes or pause trading can do so after the scan.
- **Very busy tokens** can have too many transfers to count holders from public nodes. The holders section is then marked as not read.
- **Outside services have rate limits.** At busy times a report can be incomplete. It says how many sections were read, and missing sections add a little to the score.
- **Proxies can change.** The code behind an upgradeable proxy can be replaced after the scan. The report marks proxies so you know to check again.

See also: [Investigate](investigate.md) · [Risk levels](risk-levels.md) · [Limitations](limitations.md)

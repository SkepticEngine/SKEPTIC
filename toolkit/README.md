# SKEPTIC toolkit

Small, dependency-free TypeScript helpers that SKEPTIC uses at the edge of every scan, published so you can check the same things yourself.

| Module | What it does |
|---|---|
| `address.ts` | Recognises Solana and EVM addresses. Verifies EIP-55 checksums, so a mistyped or altered mixed-case address is caught |
| `keccak.ts` | Keccak-256 as Ethereum uses it, needed for the checksum |
| `links.ts` | Reads the chain and address out of a DexScreener or block explorer link |
| `chains.ts` | The chains SKEPTIC investigates: EIP-155 ids, native coins, link formats |
| `known-tokens.ts` | Regulated stablecoins and bridged tokens whose minting and freezing powers exist by design |

The risk engine itself is not part of this package.

## Check an address from the command line

Needs Node.js 24.2 or later. Nothing to install.

```sh
cd toolkit
node bin/check.ts 0xdAC17F958D2ee523a2206206994597C13D831ec7
```

```
EVM address: 0xdAC17F958D2ee523a2206206994597C13D831ec7
Checksum: valid
Ethereum: Issuer-controlled stablecoin: USDT by Tether. Minting and freezing are part of how it is issued and redeemed, not a sign of fraud.
```

It also takes links, such as `https://dexscreener.com/base/0x…` or `https://solscan.io/token/…`, and runs offline.

## Use it in code

```ts
import { parseAddress, parseTokenLink, knownToken } from "./toolkit/src/index.ts";

parseAddress("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed");
// { kind: "evm", address: "0x5aaeb…", checksum: "valid" }

parseTokenLink("https://bscscan.com/token/0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82");
// { chain: "bsc", id: "0x0e09…", via: "explorer" }

knownToken("polygon", "0x7ceb23fd6bc0add59e62ac25578270cff1b9f619");
// { kind: "bridged", name: "WETH", by: "the Polygon PoS bridge", … }
```

## Why the known-token list exists

A regulated stablecoin such as USDC can mint new tokens and freeze accounts, and a bridged token is minted by its bridge. SKEPTIC reports those powers like on any other token, so these tokens can reach a HIGH level. The list lets a report say why the powers are there. **It never lowers the level.**

Entries are matched by chain and contract address only, never by name or symbol: a copycat called "USDT" is not on the list. Each entry was checked on-chain before it was added. To suggest a token, [open an issue](../../../issues/new/choose) with a link to the issuer's or bridge's own page that lists the address.

## Tests

```sh
cd toolkit
npm test
```

The Keccak and checksum tests use the published test vectors and the examples from EIP-55.

## License

MIT, for the contents of this folder only. See [LICENSE](LICENSE).

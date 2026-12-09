# Limitations

SKEPTIC shows what can be observed at the moment of a scan. Know these limits before you rely on a report.

## Investigate

- **Holder analysis uses the 20 largest token accounts.** One person can spread tokens over many smaller wallets.
- **Liquidity locks and burns are not checked yet.** Reports say "not checked".
- **DexScreener lists at most 30 pools per token.** For tokens with more pools, totals are shown as "at least".
- **Liquidity can still be overstated.** Pools with an unrealistic price are left out. A pool with a normal price that is paired with a token of the creator's own making can still make liquidity look larger.
- **The creator can be a launch platform.** On some launchpads the wallet that pays for creation belongs to the platform, not to the person behind the token.
- **Long wallet histories are read in part.** Dev DNA states which period was covered.

## Shadow Holders

- Relationships are indicators. Two connected wallets can belong to different people.
- Finding no connection does not prove that wallets are independent.

## Verify

- **Pages are read as plain HTML.** Content that only appears after scripts run is not seen.
- **GitHub activity does not prove that the product works,** or that the public code is what runs in production.
- **A reachable app is not a tested app.**
- Bot protection, timeouts and rate limits can block a check. The result is then INCONCLUSIVE, which says nothing about the project.

## Everywhere

- **Reports age.** Prices, holders and permissions can change minutes after a scan. Check when the report was made.
- **Data comes from third parties,** including Solana RPC providers, DexScreener and GitHub. Their mistakes and outages can reach a report.
- **Supported chains:** Solana, Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain and Elysium. Coverage of EVM chains differs per chain; see [Investigate on EVM chains](evm-chains.md#limits).

## Finding a token from a link

- **A website is read as plain HTML,** like in Verify. An address that only appears after scripts run is not seen.
- **A profile match is not proof.** A token whose DexScreener profile lists a website was set up by whoever controls that profile.
- **A name match is weaker still,** and is labelled as such.

SKEPTIC is a research tool, not financial advice.

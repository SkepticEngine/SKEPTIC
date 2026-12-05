# Risk levels

Every Investigate report ends in one of four levels and a score from 0 to 100. **A higher score means more detected risk.**

| Level | Score | Meaning |
|---|---|---|
| **LOW DETECTED RISK** | 0–24 | No risk drivers were found in the checks performed |
| **MODERATE DETECTED RISK** | 25–49 | At least one finding deserves attention |
| **ELEVATED DETECTED RISK** | 50–74 | At least one serious finding |
| **HIGH DETECTED RISK** | 75–100 | A severe finding, or several serious ones together |

## How the level is set

The most serious findings set the level, not an average. A token with one severe problem does not get a better level because everything else looks fine. Findings that set the level are marked **SETS LEVEL**.

The score is a finer view of the same findings and always stays inside its level's range. A section that could not be read adds a little to the score, because missing data is uncertainty.

## What a level does not mean

- **LOW is not "safe".** It means the checks found no risk drivers. It cannot predict what people will do.
- **HIGH is not "scam".** It describes what is possible. A regulated stablecoin can score HIGH because its issuer really can mint and freeze tokens.
- **It is not a price prediction** and not a recommendation to buy or sell.

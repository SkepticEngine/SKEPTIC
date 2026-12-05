# Verify (Proof of Utility)

Verify answers one question: does the product behind a token exist? Enter a token address, website, GitHub repository or Solana program id. Links published in the token's profile are found automatically.

## The six checks

| # | Check | Question |
|---|---|---|
| 1 | **Website Check** | Is the project's website reachable, or is it parked or down? |
| 2 | **Product Detection** | Does it link to an app, demo or documentation that opens? |
| 3 | **GitHub Intelligence** | Is there public code, and is it being worked on? |
| 4 | **Claim Verification** | How do the project's own claims compare with the evidence found? |
| 5 | **Usage Evidence** | Is a program linked to the project active on-chain? |
| 6 | **Utility Verdict** | What can be concluded, and with how much confidence? |

Each result shows when it ran, what was observed, its evidence and its limitations.

## Classifications

| Classification | Meaning |
|---|---|
| **FUNCTIONAL EVIDENCE FOUND** | A supported function was successfully tested |
| **PARTIAL EVIDENCE** | Some claims are supported; others remain unverified |
| **UNVERIFIED** | The available evidence is not enough |
| **CONTRADICTORY EVIDENCE** | An observed result conflicts with a specific claim |
| **INCONCLUSIVE** | Technical or access limits prevented the check |

FUNCTIONAL EVIDENCE FOUND needs a Live Test, in which SKEPTIC uses the product in an isolated browser. Live Tests are not offered on the website at the moment, so **PARTIAL EVIDENCE is currently the highest result a new report can reach.**

## Claims

SKEPTIC reads the claims on a project's website and marks each one:

- **Supported:** there is direct evidence, such as a public repository for an "open source" claim.
- **Partially verified:** the product the claim is about exists, but the claimed function was not tested.
- **Unverified:** nothing public supports it yet.
- **Contradicted:** something observed conflicts with it, such as a linked repository that does not exist.

Promises about performance, such as returns or accuracy, are never marked as supported. Public data cannot prove them.

## Confidence

Confidence (High, Medium or Low) says how many evidence sources could be checked. **It does not say how good the project is.**

A project is never called fraudulent because a test could not run.

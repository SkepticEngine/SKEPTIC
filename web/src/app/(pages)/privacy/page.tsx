import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="// Privacy"
      title="Privacy Policy"
      updated="6 December 2026"
      intro="What SKEPTIC stores about you, why, and what it does not collect."
      sections={[
        {
          heading: "The short version",
          body: (
            <ul>
              <li>No email, name or phone number is needed. You can use the free tools without signing in.</li>
              <li>Signing in links your activity to a public wallet address, not to your identity.</li>
              <li>Your IP address is used for rate limits, free allowances and abuse prevention.</li>
              <li>SKEPTIC never asks for your seed phrase or private key.</li>
              <li>There are no advertising trackers, and nothing is sold.</li>
            </ul>
          ),
        },
        {
          heading: "What is stored",
          body: (
            <>
              <p>
                <b className="text-text">Without signing in:</b> your IP address, to count free allowances and apply rate
                limits, and the tokens or targets you check, as part of those counts.
              </p>
              <p>
                <b className="text-text">When you sign in:</b> your wallet address, when you first and last signed in, and
                what you save in the app: your watchlist and case files. A signed cookie keeps you signed in; signing out
                ends the session on every device.
              </p>
              <p>
                <b className="text-text">When you pay:</b> the payment transaction, its amount and your credit balance and
                history. Blockchain transactions are public by nature.
              </p>
              <p>
                <b className="text-text">Security log:</b> sign-ins, paid actions and refused requests, with the wallet
                (if any), IP address, time and the target, so abuse can be investigated. It never holds signatures,
                keys or secrets.
              </p>
            </>
          ),
        },
        {
          heading: "What is public",
          body: (
            <p>
              Investigate scans by free users and Proof of Utility reports can appear in public lists and have public
              links. These show the token or project checked and the result. They do not show your wallet address or
              IP address.
            </p>
          ),
        },
        {
          heading: "Your browser",
          body: (
            <p>
              SKEPTIC uses a sign-in cookie and a short-lived cookie for the sign-in challenge. Your browser&apos;s local
              storage remembers which wallet app you used last, so it can reconnect. There are no advertising or
              cross-site tracking cookies.
            </p>
          ),
        },
        {
          heading: "Services SKEPTIC relies on",
          body: (
            <p>
              The website runs on a hosting provider and a managed database. To produce results it sends public
              identifiers, such as token addresses, wallet addresses being researched and project URLs, to blockchain
              data providers, market data services and an AI provider for summaries. Your own IP address and wallet are
              not included in those requests.
            </p>
          ),
        },
        {
          heading: "How long it is kept",
          body: (
            <p>
              Rate-limit counters are short-lived and removed automatically. Allowance counts, payment and credit
              records, and the security log are kept as long as needed for accounting and security. Your watchlist and
              case files stay until you delete them in the app.
            </p>
          ),
        },
        {
          heading: "Your choices",
          body: (
            <p>
              You can use the free tools without signing in, delete saved items in the app, and sign out at any time.
              To ask for the data linked to your wallet to be removed, contact SKEPTIC through its official channels and
              prove control of the wallet by signing a message. Payment records may be kept where the law requires it.
            </p>
          ),
        },
        {
          heading: "Changes",
          body: (
            <p>
              This policy can be updated; the date at the top shows the latest version. See also the{" "}
              <Link href="/terms" className="text-text underline hover:text-accent">
                Terms of Use
              </Link>
              .
            </p>
          ),
        },
      ]}
    />
  );
}

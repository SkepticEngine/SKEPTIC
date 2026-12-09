import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Use" };

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="// Terms"
      title="Terms of Use"
      updated="6 December 2026"
      intro="The rules for using SKEPTIC. By using the website or its tools you agree to them."
      sections={[
        {
          heading: "What SKEPTIC is",
          body: (
            <>
              <p>
                SKEPTIC is a set of research tools for Solana tokens: Discover, Investigate and Verify (Proof of
                Utility). The tools read public data, such as on-chain records, market listings, websites and public
                code repositories, and present what they find with its sources and limitations.
              </p>
            </>
          ),
        },
        {
          heading: "Not financial advice",
          body: (
            <>
              <p>
                Nothing on SKEPTIC is financial, investment, legal or tax advice, and nothing is a recommendation to
                buy, sell or hold any asset. Results describe detected risk and evidence; they are not verdicts about
                a project or its team.
              </p>
              <p>
                A low detected risk does not mean a token is safe, and a high one does not mean fraud. Crypto assets
                are volatile and you can lose all the money you put in. You make your own decisions and are
                responsible for them.
              </p>
            </>
          ),
        },
        {
          heading: "Results can be incomplete or wrong",
          body: (
            <>
              <p>
                Results depend on outside data that can be missing, delayed or wrong, and on automated checks that
                cannot see everything. A report shows what was found at the moment it ran; the situation can change
                right after. Each report lists the sections it could not read and its known limitations. Read them.
              </p>
              <p>
                AI-assisted summaries are generated from a report&apos;s findings and checked before they are shown, but
                they can still be imprecise. The findings themselves are the reference.
              </p>
            </>
          ),
        },
        {
          heading: "Your wallet and account",
          body: (
            <>
              <p>
                Signing in means signing a message with your Solana wallet. SKEPTIC never asks for your seed phrase
                or private key and never moves funds from your wallet without a transaction you approve in it. Keep
                your wallet secure: anyone who controls it can use your SKEPTIC account.
              </p>
            </>
          ),
        },
        {
          heading: "Allowances, credits and payments",
          body: (
            <>
              <p>
                Free use has limits (for example a number of scans per day), shown in the app, and they can change.
                Where paid features are offered, prices are shown before you confirm. Intelligence Credits are used
                only inside SKEPTIC, have no cash value and cannot be transferred or exchanged back. Blockchain
                payments cannot be reversed once confirmed, so check the details before you approve them.
              </p>
              <p>
                If a paid action could not run because of a problem on SKEPTIC&apos;s side, the credits held for it are
                released. A result you disagree with is not a failed run.
              </p>
            </>
          ),
        },
        {
          heading: "Acceptable use",
          body: (
            <>
              <p>You agree not to:</p>
              <ul>
                <li>overload, scrape at scale, or try to get around rate limits and allowances;</li>
                <li>try to break into, disrupt or reverse-engineer the service or other users&apos; accounts;</li>
                <li>use Verify or Live Test against sites you have no right to test, or to attack any service;</li>
                <li>present SKEPTIC results as something they are not, for example as an endorsement or a guarantee.</li>
              </ul>
              <p>Access can be limited or ended for use that breaks these rules.</p>
            </>
          ),
        },
        {
          heading: "Public reports",
          body: (
            <p>
              Investigate results and Proof of Utility reports can be public: each report has its own link and may
              appear in public lists of recent reports. They show the token or project checked and the result, never
              who ran the check. Do not submit anything private as a target.
            </p>
          ),
        },
        {
          heading: "The service is provided as is",
          body: (
            <p>
              SKEPTIC is provided &quot;as is&quot; and &quot;as available&quot;, without warranties of any kind. Features can
              change, be paused or be removed. To the extent the law allows, SKEPTIC is not liable for losses that
              come from using or relying on the service, including trading losses.
            </p>
          ),
        },
        {
          heading: "Changes to these terms",
          body: (
            <p>
              These terms can be updated. The date at the top shows the latest version, and using SKEPTIC after a
              change means you accept the new version. See also the{" "}
              <Link href="/privacy" className="text-text underline hover:text-accent">
                Privacy Policy
              </Link>
              .
            </p>
          ),
        },
      ]}
    />
  );
}

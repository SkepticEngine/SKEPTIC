import type { Metadata } from "next";
import Link from "next/link";
import { Container, PageIntro, SectionTitle } from "@/components/PageIntro";

export const metadata: Metadata = { title: "Docs" };

type Section = { id: string; title: string; body: React.ReactNode };

function List({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="mt-4 space-y-2 text-[0.95rem] text-muted">
      {items.map((x, i) => (
        <li key={i} className="flex gap-2">
          <span className="text-faint">–</span>
          <span>{x}</span>
        </li>
      ))}
    </ul>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return <p className="mt-4 max-w-3xl text-[0.98rem] leading-relaxed text-muted">{children}</p>;
}

function Steps({ steps }: { steps: { name: string; text: string }[] }) {
  return (
    <ol className="mt-5 grid gap-3 sm:grid-cols-2">
      {steps.map((s, i) => (
        <li key={s.name} className="rounded-2xl border border-border bg-surface p-5">
          <p className="font-mono text-[0.72rem] text-faint">{String(i + 1).padStart(2, "0")}</p>
          <h3 className="mt-1 font-display text-lg font-semibold">{s.name}</h3>
          <p className="mt-2 text-[0.9rem] text-muted">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}

function Cards({ items }: { items: { k: string; v: string }[] }) {
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2">
      {items.map((x) => (
        <div key={x.k} className="rounded-2xl border border-border bg-surface p-5">
          <p className="font-mono text-[0.72rem] uppercase tracking-[0.1em] text-accent">{x.k}</p>
          <p className="mt-2 text-[0.9rem] text-muted">{x.v}</p>
        </div>
      ))}
    </div>
  );
}

const b = (s: string) => <b className="text-text">{s}</b>;

/* ---------------------------------------------------------------- Core tools */

const CORE: Section[] = [
  {
    id: "why",
    title: "Why SKEPTIC",
    body: (
      <>
        <P>
          Most crypto tools answer one question: is this token risky? SKEPTIC is built to answer the
          questions that come after it.
        </P>
        <List
          items={[
            "Who is behind it, and what have they launched before?",
            "Is the product real, and does it work?",
            "Are the holders connected?",
            "Which new project is worth researching before the hype?",
            "What changes after you have invested?",
          ]}
        />
        <P>
          One platform connects Discover, Investigate and Verify, so the evidence from one tool
          carries into the next. SKEPTIC does not tell anyone what to buy. It gives the evidence to
          decide for yourself.
        </P>
        <P>
          Two choices shape the whole design. SKEPTIC is {b("multi-chain")}: tokens and their risks do
          not stay on one chain, so every tool is built to work across chains. And SKEPTIC checks
          {" "}{b("security claims")}, not only product claims: Quantum X-Ray tests whether projects that
          call themselves quantum-resistant can back it up.
        </P>
      </>
    ),
  },
  {
    id: "principles",
    title: "Build principles",
    body: (
      <List
        items={[
          <>{b("Real data only.")} A tool is marked live only once it works with real data. Static or simulated dashboards are never shown as working tools.</>,
          <>{b("Evidence first.")} Each finding links to where it came from: a transaction, an account, a holder list, a page that loaded, a screenshot.</>,
          <>{b("Careful wording.")} A low detected risk does not mean safe. Wallet relationships are potential, never confirmed common ownership. A product that cannot be tested is never called fraudulent.</>,
          <>{b("No custody.")} SKEPTIC never asks for a private key and never sends a transaction for you.</>,
          <>{b("Progressive release.")} Basic versions ship first; advanced features ship when they are technically ready.</>,
        ]}
      />
    ),
  },
  {
    id: "investigate",
    title: "Investigate",
    body: (
      <>
        <P>You paste a token address and get a structured report, built in four steps.</P>
        <Steps
          steps={[
            { name: "Read the chain", text: "Token identity, metadata, age, supply, and mint and freeze authority are read directly from the blockchain." },
            { name: "Collect market data", text: "Liquidity pools, price and trading activity are gathered for the token." },
            { name: "Look at the people", text: "Holder distribution, top-holder concentration and the deployer's address and history are traced." },
            { name: "Classify and summarise", text: "A fixed rule set places the findings in one of four detected-risk levels. An AI-assisted summary then explains them in plain words; the AI does not decide the level." },
          ]}
        />
        <P>Risk levels: Low, Moderate, Elevated and High detected risk.</P>
      </>
    ),
  },
  {
    id: "proof-of-utility",
    title: "Proof of Utility & Live Test",
    body: (
      <>
        <P>
          The flagship tool. Token scanners look at the token; Proof of Utility looks at the product
          behind it and asks which claims have observable evidence.
        </P>
        <Steps
          steps={[
            { name: "Find the product", text: "Website, app, public demo and documentation are located and checked for availability." },
            { name: "Extract the claims", text: "What the project says its product does is read from its own pages, with AI assistance." },
            { name: "Gather evidence", text: "Public repositories (commits, contributors, releases) and on-chain program activity are checked where they exist." },
            { name: "Run a Live Test", text: "For supported apps, an isolated browser opens the app, performs one safe predefined action and records what happened." },
          ]}
        />
        <P>Example: a project that claims to run an AI agent.</P>
        <List
          items={[
            "SKEPTIC opens the app in an automated browser.",
            "It checks that the agent feature can actually be started.",
            "It sends a safe test input.",
            "It checks whether the app answers in the way the claimed function implies.",
            "If the project claims on-chain transactions, SKEPTIC looks for transactions that can be validly linked to the app.",
            "The result is saved as a full report: tested URL, feature, timestamp, result, screenshot or log, evidence, limitations and conclusion.",
          ]}
        />
        <P>The conclusion is one of five classes:</P>
        <List
          items={[
            "Functional evidence found: a supported function was tested successfully.",
            "Partial evidence: some claims are supported, others remain unverified.",
            "Unverified: available evidence is insufficient.",
            "Contradictory evidence: observed results conflict with a specific claim.",
            "Inconclusive: testing was prevented by technical or access limits.",
          ]}
        />
        <P>
          A successful test only shows that the tested action behaved as observed under the documented
          conditions. It does not measure quality or the full product.
        </P>
      </>
    ),
  },
  {
    id: "people",
    title: "Dev DNA & Shadow Holders",
    body: (
      <List
        items={[
          <>{b("Dev DNA")} starts from the deployer address and looks for earlier launches and the wallets that funded it, with the supporting transactions. A new token does not always mean a new developer.</>,
          <>{b("Shadow Holders")} looks past the holder count: large wallets, supply concentration and shared funding between top holders, always labelled as potential.</>,
          "The basic versions focus on useful, reproducible data rather than full-network clustering, which comes later.",
        ]}
      />
    ),
  },
  {
    id: "discover",
    title: "Discover",
    body: (
      <List
        items={[
          "A live feed of newly detected tokens with age, liquidity, holder count, basic activity, risk indicators and website links.",
          "The Utility Discovery lane lists projects with observable product evidence: a public app, a demo, a repository, recent development or a previous verification report.",
          "Every entry has a one-click link to a full investigation. Being listed is not an endorsement.",
        ]}
      />
    ),
  },
  {
    id: "case-files",
    title: "Watchlist & Case Files",
    body: (
      <List
        items={[
          "Save tokens, investigation reports and verification reports.",
          "Reopen earlier findings exactly as they were, and refresh them by hand.",
          "Automated monitoring and alerts follow after launch.",
        ]}
      />
    ),
  },
  {
    id: "access",
    title: "Access & credits",
    body: (
      <>
        <P>
          Basic research is free: a daily allowance of scans, the discovery feed and a monthly utility
          check. Holding SKPT raises those limits and lowers credit prices; holdings are checked on-chain
          and are never spent. Premium actions use Intelligence Credits (SC), internal usage units bought
          with USDC that are not a tradable token.
        </P>
        <List
          items={[
            "The cost is shown before every run.",
            "Credits are reserved before an expensive run and charged only after a result.",
            "A failed run releases its credits. Duplicate charges are prevented, and every movement is in the history.",
          ]}
        />
        <P>
          Tiers and prices are on{" "}
          <Link href="/tokenomics" className="text-text underline">Tokenomics</Link>.
        </P>
      </>
    ),
  },
  {
    id: "architecture",
    title: "Architecture",
    body: (
      <>
        <P>SKEPTIC is one web application with a small number of supporting services.</P>
        <Cards
          items={[
            { k: "Web app", v: "Next.js, React and Tailwind CSS. Pages and the API live in one codebase." },
            { k: "Database", v: "PostgreSQL stores reports, watchlists, case files, usage counts and the credit ledger." },
            { k: "Chain data", v: "Blockchain RPC nodes and market-data sources, with short-lived caching to limit repeat calls." },
            { k: "Live Test sandbox", v: "Browser automation in an isolated environment with network and domain restrictions and request limits." },
            { k: "Sign-in", v: "Sign in with a Solana wallet by signing a message. No password, no private key." },
            { k: "Payments", v: "Credits are bought with USDC and recorded in a transactional ledger." },
            { k: "Ask SKEPTIC", v: "Bots on X and Telegram answer token questions with the same engine as the website." },
            { k: "Feature switches", v: "Any tool can be switched off quickly during an outage without taking the rest of the site down." },
          ]}
        />
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <List
        items={[
          "No custody of private keys, and no transactions sent on a user's behalf.",
          "Website checks connect only to public addresses that were validated first, to block requests into private networks.",
          "Live Tests run in isolated environments with strict network limits.",
          "Input validation and rate limits on every public endpoint.",
          "Transactional credit accounting and audit logs.",
        ]}
      />
    ),
  },
  {
    id: "build-order",
    title: "Build order",
    body: (
      <>
        <P>The first release is built in this order, so each layer rests on a working one below it.</P>
        <Steps
          steps={[
            { name: "Core experience", text: "Website, wallet sign-in, real token data, basic investigation reports and a live discovery feed." },
            { name: "Flagship differentiator", text: "Proof of Utility evidence checks, supported Live Test scenarios, evidence storage and verification reports." },
            { name: "Connected intelligence", text: "Basic Dev DNA, basic Shadow Holders, Watchlist and Case Files." },
            { name: "Membership & credits", text: "Holder tiers, credit purchases, credit deductions and usage limits." },
          ]}
        />
        <P>
          A tool counts as launched only after its acceptance check: real data and reproducible findings
          for Investigate, actual automated tests with documented evidence for Proof of Utility, accurate
          holder concentration for Shadow Holders, persistent saving for Watchlist, and correct payments,
          balances, deductions and refunds for credits. Each chain and Quantum X-Ray go through the
          same checks before they are switched on. Dates are on the{" "}
          <Link href="/roadmap" className="text-text underline">Roadmap</Link>.
        </P>
      </>
    ),
  },
];

/* ---------------------------------------------------------------- Multi-chain and Quantum X-Ray */

const CROSS_CHAIN: Section[] = [
  {
    id: "multichain",
    title: "Multi-chain",
    body: (
      <>
        <P>
          SKEPTIC is multi-chain by design: every SKEPTIC tool is built to run on more than one chain,
          with Solana as its home chain. A token is identified by its chain and its address, so reports, scan
          allowances, watchlists and Case Files work the same way on every chain. Each tool keeps one
          reader per chain behind a shared engine, and findings, risk levels and evidence links look the
          same wherever the token lives.
        </P>
        <P>
          Chains: Solana, Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain and Elysium.
          Where an outside data source does not cover a chain, SKEPTIC reads the chain itself or marks
          that part of the report as not checked, never as safe.
        </P>
        <P>
          A chain is switched on for a tool only after the tool has been checked on that chain&apos;s
          live data. Where each tool stands today:
        </P>
        <div className="mt-5 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-left text-[0.9rem]">
            <thead className="bg-surface font-mono text-[0.72rem] uppercase tracking-[0.1em] text-faint">
              <tr>
                <th className="px-4 py-3">Tool</th>
                <th className="px-4 py-3">Solana</th>
                <th className="px-4 py-3">EVM chains</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-muted">
              {[
                ["Investigate", "Live", "Live"],
                ["Ask SKEPTIC bots (on X and Telegram)", "Live", "Live"],
                ["Proof of Utility: website, repository, Live Test", "Live", "Chain-independent"],
                ["Proof of Utility: on-chain activity", "Live", "Planned"],
                ["Dev DNA & Shadow Holders", "Basic", "Planned"],
                ["Discover", "Live", "Planned"],
                ["Watchlist & Case Files", "Live", "With Investigate"],
                ["Quantum X-Ray", "Planned", "Planned"],
              ].map(([tool, sol, evm]) => (
                <tr key={tool}>
                  <td className="px-4 py-3 text-text">{tool}</td>
                  <td className="px-4 py-3">{sol}</td>
                  <td className="px-4 py-3">{evm}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <P>
          Membership and credits stay on Solana: SKPT is a Solana token and credits are paid in USDC on
          Solana, whatever chain the researched token is on.
        </P>
      </>
    ),
  },
  {
    id: "quantum-x-ray",
    title: "Quantum X-Ray",
    body: (
      <>
        <P>
          Quantum X-Ray is the SKEPTIC module for quantum security claims. Where Proof of Utility asks
          whether a product works, Quantum X-Ray asks whether a project that claims to be
          quantum-resistant has technical evidence behind that claim. It shares the engine, evidence
          store, reports and Case Files of the rest of SKEPTIC and is not a separate product.
        </P>
        <Steps
          steps={[
            { name: "Take any input", text: "A token address, a project website, a code repository or a documentation link. SKEPTIC finds the project and collects its public technical material." },
            { name: "Find the claims", text: "Website, docs, whitepaper and repository are read for claims about quantum resistance: quantum-safe wallets, post-quantum signatures, post-quantum infrastructure." },
            { name: "Detect the cryptography", text: "Source code, dependencies and docs are scanned for the algorithms in use, separating conventional ones (ECDSA, Ed25519, RSA) from NIST post-quantum standards (ML-KEM, ML-DSA, SLH-DSA)." },
            { name: "Assess the risk", text: "Quantum-related risk is reviewed across signatures, authentication, encryption, key management and infrastructure, keeping risks inherited from the underlying chain apart from risks specific to the project." },
          ]}
        />
        <P>
          The readiness assessment covers implementation, technical evidence, migration plan, source
          availability and independent audits. Each gets one status:
        </P>
        <List items={["Evidence supported", "Partially supported", "Unverified", "Contradictory evidence", "Insufficient data"]} />
        <P>
          Each report lists the claims found, the algorithms detected, the implementation evidence,
          possible concerns, source links, a scan timestamp, and its confidence and limits. A numeric
          readiness score will only be added once its method has been published and tested.
        </P>
        <List
          items={[
            <>{b("No certification.")} Quantum X-Ray never declares a project quantum-safe. It reports what evidence exists and what does not.</>,
            <>{b("A library is not proof.")} Finding a post-quantum library in the code does not prove it is used, or used correctly.</>,
            <>{b("AI is not evidence.")} AI helps read documents, but its assumptions are never shown as verified facts.</>,
            <>{b("Read-only.")} Repositories are read, not run. Anything executable is only tested in an isolated environment, and outside content is treated as untrusted.</>,
            <>{b("No quantum hardware.")} The analysis rests on recognised standards and verifiable technical information.</>,
          ]}
        />
        <P>Phases:</P>
        <Steps
          steps={[
            { name: "Phase 1: MVP", text: "Claim detection, website, docs and repository analysis, algorithm detection, and evidence-based reports." },
            { name: "Phase 2: Advanced", text: "Deeper cryptographic analysis, a readiness score, quantum questions through Ask SKEPTIC on X, history comparison and Case Files." },
            { name: "Phase 3: Monitoring", text: "Continuous project monitoring, cryptographic migration tracking, security alerts and a full dashboard for members." },
          ]}
        />
        <P>
          Free users get basic claim detection and a short assessment. Detailed cryptographic analysis,
          full reports, history and alerts use membership or credits.
        </P>
      </>
    ),
  },
];

/** One flow: multi-chain and Quantum X-Ray sit next to the tools they belong with. */
const ORDER = [
  "why",
  "principles",
  "multichain",
  "investigate",
  "proof-of-utility",
  "quantum-x-ray",
  "people",
  "discover",
  "case-files",
  "access",
  "architecture",
  "security",
  "build-order",
];
const ALL = [...CORE, ...CROSS_CHAIN];
const SECTIONS: Section[] = ORDER.map((id) => ALL.find((s) => s.id === id)!);

export default function DocsPage() {
  return (
    <Container>
      <PageIntro eyebrow="// Docs" title="How SKEPTIC is built.">
        A multi-chain intelligence platform: what each tool does, where its evidence comes from, how
        the platform fits together, and the order in which it is built.
      </PageIntro>

      <div className="grid gap-12 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
          <p className="font-mono text-[0.68rem] uppercase tracking-[0.14em] text-faint">On this page</p>
          <ul className="mt-3 space-y-2 text-[0.88rem]">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="text-muted transition-colors hover:text-text">
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-16">
          {SECTIONS.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-24 border-t border-border pt-6">
              <SectionTitle>{s.title}</SectionTitle>
              {s.body}
            </section>
          ))}
        </div>
      </div>
    </Container>
  );
}

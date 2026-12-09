import Link from "next/link";
import { PageHero } from "@/components/app/PageHero";
import { connection } from "next/server";
import { Suspense } from "react";
import { utc } from "@/components/investigate/format";
import { SavedCombined } from "@/components/saved/SavedCombined";
import { SavedInvestigation } from "@/components/saved/SavedInvestigation";
import { ReportView } from "@/components/utility/ReportView";
import { getSession } from "@/lib/auth/session";
import type { InvestigationReport } from "@/lib/investigate/types";
import { getCaseFile, type CombinedReport } from "@/lib/saved";
import type { UtilityReport } from "@/lib/utility/types";

export const metadata = { title: "Case file" };

/** /app/case-files/<id>: one saved report, reopened exactly as it was saved. */
export default function CaseFilePage({ params }: PageProps<"/app/case-files/[id]">) {
  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Breadcrumb" className="font-mono text-[0.75rem] text-faint">
        <Link href="/app/case-files" className="hover:text-text">
          Case Files
        </Link>{" "}
        / Saved report
      </nav>
      <Suspense fallback={<p className="font-mono text-[0.75rem] text-faint">Opening the case file…</p>}>
        <CaseFile params={params} />
      </Suspense>
    </div>
  );
}

async function CaseFile({ params }: { params: PageProps<"/app/case-files/[id]">["params"] }) {
  await connection();
  const session = await getSession();
  if (!session) return null; // the layout gate already handled this
  const { id } = await params;
  const file = await getCaseFile(session.address, id).catch(() => undefined);
  if (file === undefined) return <Notice title="The case file could not be opened">Your saved research could not be reached right now. Try again in a moment.</Notice>;
  if (!file) return <Notice title="Case file not found">It may have been deleted, or it belongs to another wallet.</Notice>;

  const fresh =
    file.kind === "investigation" || file.kind === "combined"
      ? { href: `/app/investigate/${file.target}`, label: "Run a fresh investigation" }
      : file.reportId
        ? { href: `/app/verify/${file.reportId}`, label: "Open the public report" }
        : null;

  return (
    <>
      <PageHero compact asHeading={false} title="Case Files" art="/art/case-files-hero.webp" />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-border bg-surface-2 px-4 py-3">
        <p className="text-[0.8125rem] text-muted">
          <span className="font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-accent">Saved {utc(file.savedAt)}</span>
          <span className="mx-2 text-faint">·</span>
          This is the report as it was when you saved it. On-chain data may have changed since.
          {file.kind === "investigation" && " Dev DNA and Shadow Holders are not part of the saved copy; a fresh run reads them again."}
        </p>
        {fresh && (
          <Link href={fresh.href} className="rounded-[9px] bg-accent px-3.5 py-2 text-[0.8125rem] font-semibold text-[#0e0e0e] hover:opacity-90">
            {fresh.label}
          </Link>
        )}
      </div>
      {file.kind === "combined" ? (
        <SavedCombined report={file.report as CombinedReport} />
      ) : file.kind === "investigation" ? (
        <SavedInvestigation report={file.report as InvestigationReport} />
      ) : (
        <ReportView report={file.report as UtilityReport} earlier={[]} />
      )}
    </>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section role="alert" className="max-w-xl rounded-[14px] border border-border bg-surface p-5">
      <h1 className="font-display text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{children}</p>
      <Link href="/app/case-files" className="mt-4 inline-block rounded-[9px] border border-border px-4 py-2 text-sm text-muted hover:text-text">
        Back to Case Files
      </Link>
    </section>
  );
}

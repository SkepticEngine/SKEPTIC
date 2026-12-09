import Link from "next/link";
import { PageHero } from "@/components/app/PageHero";
import { connection } from "next/server";
import { Suspense } from "react";
import { SaveActions } from "@/components/saved/SaveActions";
import { ReportSkeleton, ReportView } from "@/components/utility/ReportView";
import { evidenceStore, targetKey } from "@/lib/utility/storage";

export const metadata = { title: "Proof of Utility report" };

/** /app/verify/<reportId>: a stored Proof of Utility report. Public, no sign-in. */
export default function ReportPage({ params }: PageProps<"/app/verify/[reportId]">) {
  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Breadcrumb" className="font-mono text-[0.75rem] text-faint">
        <Link href="/app/verify" className="hover:text-text">
          Proof of Utility
        </Link>{" "}
        / Report
      </nav>
      <Suspense fallback={<ReportSkeleton />}>
        <Report params={params} />
      </Suspense>
    </div>
  );
}

async function Report({ params }: { params: PageProps<"/app/verify/[reportId]">["params"] }) {
  await connection();
  const { reportId } = await params;
  let report;
  try {
    report = await evidenceStore().get(reportId);
  } catch {
    return (
      <Notice title="The report could not be loaded">
        Reading the evidence store failed. Try again in a moment.
      </Notice>
    );
  }
  if (!report) {
    return (
      <Notice title="Report not found">
        No stored report has the id <span className="break-all font-mono">{reportId}</span>.
      </Notice>
    );
  }
  const earlier = await evidenceStore()
    .listByTarget(targetKey(report), 10)
    .catch(() => []);
  return (
    <>
      <PageHero compact asHeading={false} title="Verify" art="/art/verify-hero.webp" />
      <SaveActions kind="utility" reportId={report.id} watch={report.input.mint ? { mint: report.input.mint, label: null } : undefined} />
      <ReportView report={report} earlier={earlier} />
    </>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section role="alert" className="max-w-xl rounded-[14px] border border-border bg-surface p-5">
      <h1 className="font-display text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-muted">{children}</p>
      <Link
        href="/app/verify"
        className="mt-4 inline-block rounded-[9px] border border-border px-4 py-2 text-sm text-muted hover:text-text"
      >
        Run a check
      </Link>
    </section>
  );
}

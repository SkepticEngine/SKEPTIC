import { Suspense } from "react";
import { InvestigateReport } from "@/components/investigate/InvestigateReport";

export async function generateMetadata({ params }: PageProps<"/app/investigate/[mint]">) {
  const { mint } = await params;
  return { title: `Investigate ${mint.slice(0, 4)}…${mint.slice(-4)}` };
}

/** /app/investigate/<mint>: the report. Not behind the sign-in gate: free scans need no wallet. */
export default function ReportPage({ params }: PageProps<"/app/investigate/[mint]">) {
  return (
    <Suspense fallback={<p className="font-mono text-[0.75rem] text-faint">Loading…</p>}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: { params: PageProps<"/app/investigate/[mint]">["params"] }) {
  const { mint } = await params;
  const decoded = decodeURIComponent(mint).trim();
  return <InvestigateReport key={decoded} mint={decoded} />;
}

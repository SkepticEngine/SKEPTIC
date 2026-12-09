import Link from "next/link";
import type { ReportSummary } from "@/lib/utility/storage";
import type { UtilityReport } from "@/lib/utility/types";
import { CLAIM_LABEL, utilityView } from "@/lib/utility/view";
import { seconds, utc } from "./classes";
import { CheckCard, LiveTestCard } from "./CheckCard";
import { ProofCard, TONE, ToneIcon } from "./ProofCard";
import { EvidenceLinks, Limitation, ReportCard, Row, Rows, StatusPill } from "./parts";
import { ClassificationLegend, VerificationBadge } from "./VerificationBadge";

function targetLabel(r: UtilityReport): string {
  const t = r.sources.token;
  if (t?.symbol) return `$${t.symbol}${t.name ? ` · ${t.name}` : ""}`;
  return r.input.url ?? r.input.github ?? r.input.mint ?? r.input.programId ?? "Unknown target";
}

export function ReportView({ report, earlier }: { report: UtilityReport; earlier: ReportSummary[] }) {
  const view = utilityView(report);
  const { sources } = report;
  const others = earlier.filter((e) => e.id !== report.id);

  return (
    <div className="grid gap-5 min-[1100px]:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-8">
        <ProofCard report={report} view={view} />

        <h2 className="mt-2 font-display text-lg font-semibold">
          Six checks <span className="font-mono text-[0.75rem] font-normal text-faint">· {targetLabel(report)} · {utc(report.createdAt)}</span>
        </h2>

        {view.checks.website && <CheckCard num={1} check={view.checks.website} />}
        {view.checks.product && <CheckCard num={2} check={view.checks.product} />}
        {view.checks.github && <CheckCard num={3} check={{ ...view.checks.github, name: "GitHub Intelligence" }} />}

        <ReportCard
          id="check-4"
          title={
            <>
              <span className="mr-2 font-mono text-accent">4</span>
              Claim Verification
            </>
          }
          badge={<StatusPill label={`${view.claims.filter((c) => c.id.startsWith("feature:")).length} product claims`} color="var(--faint)" />}
        >
          <p className="border-b border-border px-4 py-3 text-[0.8125rem] text-muted sm:px-[22px]">
            Each claim the project makes is compared with what the other checks found. Related evidence means the
            product exists; it does not prove the claimed function works.
          </p>
          {view.claims.length ? (
            <ul>
              {view.claims.map((c) => {
                const s = CLAIM_LABEL[c.status];
                return (
                  <li key={c.id} className="border-b border-border px-4 py-3 last:border-b-0 sm:px-[22px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2 text-[0.9rem] font-medium">
                        <ToneIcon tone={s.tone} className="size-4" />
                        &ldquo;{c.claim}&rdquo;
                      </span>
                      <StatusPill label={s.label} color={TONE[s.tone]} />
                    </div>
                    <p className="mt-1 text-[0.8125rem] text-muted">{c.basis}</p>
                    <small className="font-mono text-[0.7rem] text-faint">Source: {c.source}</small>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="px-4 py-4 text-[0.8125rem] text-muted sm:px-[22px]">No claims were found to verify.</p>
          )}
        </ReportCard>

        <div className="flex flex-col gap-5">
          {view.checks.usage && <CheckCard num={5} check={{ ...view.checks.usage, name: "Usage Evidence (on-chain)" }} />}
          <LiveTestCard liveTest={report.liveTest} />
        </div>

        <ReportCard
          id="check-6"
          title={
            <>
              <span className="mr-2 font-mono text-accent">6</span>
              Utility Verdict
            </>
          }
          badge={<VerificationBadge label={report.classification.label} size="sm" />}
        >
          <Rows>
            <Row label="Verdict">{view.verdict.headline}</Row>
            <Row label="Classification">
              <VerificationBadge label={report.classification.label} size="sm" />
            </Row>
            <Row label="Why">{report.classification.reason}</Row>
            <Row label="Confidence">
              <b>{view.verdict.confidence.level}</b>
              <span className="text-muted"> · {view.verdict.confidence.reason}</span>
            </Row>
            <Row label="Executed" mono>
              {utc(report.createdAt)} · took {seconds(report.durationMs)}
            </Row>
          </Rows>
          <Limitation title="Reminder">
            A successful check verifies only the behavior observed under the documented test conditions, at the time
            recorded above. SKEPTIC never labels a project fraudulent because a check could not run. This is not a
            recommendation to buy or sell.
          </Limitation>
          {report.limitations.length > 0 && (
            <div className="mx-4 mb-5 text-[0.8125rem] text-muted sm:mx-[22px]">
              <p className="font-mono text-[0.65rem] uppercase tracking-[0.12em] text-faint">Report limitations</p>
              <ul className="mt-1.5 list-disc pl-5">
                {report.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          )}
        </ReportCard>
      </div>

      <aside className="flex min-w-0 flex-col gap-5 min-[1100px]:col-span-4">
        <ReportCard title="Classifications">
          <div className="p-4">
            <ClassificationLegend current={report.classification.label} />
          </div>
        </ReportCard>

        <ReportCard title="Sources found">
          <Rows>
            <Row label="Websites">
              {sources.websites.length ? (
                <EvidenceLinks evidence={sources.websites.map((w) => ({ label: w.source, url: w.url }))} />
              ) : (
                <span className="text-faint">None found</span>
              )}
            </Row>
            <Row label="GitHub">
              {sources.github.length ? (
                <EvidenceLinks evidence={sources.github.map((g) => ({ label: g.source, url: g.url }))} />
              ) : (
                <span className="text-faint">None found</span>
              )}
            </Row>
            <Row label="Programs">
              {sources.programs.length ? (
                <ul className="flex flex-col gap-1">
                  {sources.programs.map((p) => (
                    <li key={p.id} className="text-[0.8125rem]">
                      <span className="text-muted">{p.source}: </span>
                      <a
                        href={`https://solscan.io/account/${encodeURIComponent(p.id)}`}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="break-all font-mono text-[0.75rem] underline decoration-border-strong underline-offset-2 hover:decoration-accent"
                      >
                        {p.id}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-faint">None found</span>
              )}
            </Row>
            {sources.socials.length > 0 && (
              <Row label="Socials">
                <EvidenceLinks evidence={sources.socials.map((s) => ({ label: s.type, url: s.url }))} />
              </Row>
            )}
          </Rows>
          {sources.notes.length > 0 && (
            <ul className="list-disc px-4 py-3 pl-8 text-[0.8125rem] text-muted sm:px-[22px] sm:pl-10">
              {sources.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
        </ReportCard>

        <ReportCard title="Earlier reports for this target">
          {others.length ? (
            <ul>
              {others.map((e) => (
                <li key={e.id} className="border-b border-border last:border-b-0">
                  <Link
                    href={`/app/verify/${e.id}`}
                    className="flex flex-col gap-1.5 px-4 py-3 hover:bg-surface-2 sm:px-[22px]"
                  >
                    <span className="font-mono text-[0.75rem] text-muted">{utc(e.createdAt)}</span>
                    <VerificationBadge label={e.classification} size="sm" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-4 text-[0.8125rem] text-muted sm:px-[22px]">No other stored report for this target.</p>
          )}
        </ReportCard>

        <Link
          href="/app/verify"
          className="rounded-[10px] border border-border px-4 py-2.5 text-center text-sm text-muted hover:border-border-strong hover:text-text"
        >
          Run another check
        </Link>
      </aside>
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading report" className="grid gap-5 min-[1100px]:grid-cols-12">
      <div className="flex flex-col gap-5 min-[1100px]:col-span-8">
        {[220, 180, 180].map((h, i) => (
          <div key={i} className="animate-pulse rounded-[14px] border border-border bg-surface" style={{ height: h }} />
        ))}
      </div>
      <div className="h-[320px] animate-pulse rounded-[14px] border border-border bg-surface min-[1100px]:col-span-4" />
    </div>
  );
}

import type { CheckResult, LiveTestResult, Observation } from "@/lib/utility/types";
import { artifactHref, CHECK_STATUS, seconds, utc } from "./classes";
import { EvidenceLinks, Limitation, ReportCard, Row, Rows, StatusPill } from "./parts";

const WEIGHT: Record<Observation["weight"], { label: string; color: string }> = {
  supports: { label: "SUPPORTS", color: "var(--v-functional)" },
  neutral: { label: "CONTEXT", color: "var(--faint)" },
  conflicts: { label: "CONFLICTS", color: "var(--v-contradictory)" },
  blocked: { label: "BLOCKED", color: "var(--v-inconclusive)" },
};

/** One Proof of Utility check (A website, C GitHub, D on-chain) with result, timestamp, evidence and limitations. */
/** `num` replaces the spec letter in the title (the six numbered checks). */
export function CheckCard({ check, num }: { check: CheckResult; num?: number }) {
  const s = CHECK_STATUS[check.status];
  return (
    <ReportCard
      id={`check-${num ?? check.letter}`}
      title={
        <>
          <span className="mr-2 font-mono text-accent">{num ?? check.letter}</span>
          {check.name}
        </>
      }
      badge={<StatusPill label={s.label} color={s.color} />}
    >
      <Rows>
        <Row label="Result">{check.result}</Row>
        <Row label="Executed" mono>
          {utc(check.checkedAt)} · took {seconds(check.durationMs)}
        </Row>
        {check.observations.length > 0 && (
          <Row label="Observations">
            <ul className="flex flex-col gap-3">
              {check.observations.map((o, i) => {
                const w = WEIGHT[o.weight];
                return (
                  <li key={`${o.label}-${i}`} className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{o.label}</span>
                      <span className="font-mono text-[0.625rem] tracking-[0.08em]" style={{ color: w.color }}>
                        [{w.label}]
                      </span>
                    </div>
                    <p className="mt-0.5 text-[0.8125rem] text-muted">{o.detail}</p>
                    {o.evidence.length > 0 && (
                      <div className="mt-1">
                        <EvidenceLinks evidence={o.evidence} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Row>
        )}
        <Row label="Evidence">
          <EvidenceLinks evidence={check.evidence} />
        </Row>
      </Rows>
      {check.limitations.length > 0 && (
        <Limitation title={check.limitations.length > 1 ? "Limitations" : "Limitation"}>
          {check.limitations.length === 1 ? (
            check.limitations[0]
          ) : (
            <ul className="mt-1 list-disc pl-5">
              {check.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </Limitation>
      )}
    </ReportCard>
  );
}

const LIVE_RESULT: Record<LiveTestResult["result"], { label: string; color: string }> = {
  passed: { label: "PASSED", color: "var(--v-functional)" },
  inconclusive: { label: "INCONCLUSIVE", color: "var(--v-inconclusive)" },
};

/**
 * Check B, Live Test: tested URL, feature, interaction, result, timestamp,
 * screenshots, execution log, evidence and limitations. Without a result (no
 * Live Test requested, or no URL to test) it says so.
 */
export function LiveTestCard({ liveTest }: { liveTest?: LiveTestResult }) {
  const title = (
    <>
      <span className="mr-2 font-mono text-accent">B</span>
      Live Test
    </>
  );
  if (!liveTest) {
    return (
      <ReportCard id="check-B" title={title} badge={<StatusPill label="NOT RUN" color="var(--faint)" />}>
        <Rows>
          <Row label="Result">Live Test: not run. This report contains no Live Test result.</Row>
        </Rows>
        <Limitation>
          Without a Live Test no product function was exercised, so this report cannot reach FUNCTIONAL EVIDENCE
          FOUND. Not running a test says nothing negative about the project.
        </Limitation>
      </ReportCard>
    );
  }

  const r = LIVE_RESULT[liveTest.result];
  const { interaction: it, artifacts, network } = liveTest;
  const shots = [
    { key: artifacts.screenshotBefore, label: "Before submitting" },
    { key: artifacts.screenshot, label: "After the test" },
  ]
    .map((x) => ({ ...x, href: artifactHref(x.key) }))
    .filter((x): x is { key: string; label: string; href: string } => !!x.href);
  const logHref = artifactHref(artifacts.log);

  return (
    <ReportCard id="check-B" title={title} badge={<StatusPill label={r.label} color={r.color} />}>
      <Rows>
        <Row label="Tested URL" mono>
          {liveTest.testedUrl}
          {liveTest.finalUrl && liveTest.finalUrl !== liveTest.testedUrl && (
            <span className="block text-faint">ended on {liveTest.finalUrl}</span>
          )}
        </Row>
        <Row label="Tested feature">{liveTest.testedFeature}</Row>
        <Row label="Executed" mono>
          {utc(liveTest.executedAt)} · took {seconds(liveTest.durationMs)}
        </Row>
        <Row label="Result">{liveTest.summary}</Row>
        <Row label="Interaction">
          <ul className="flex flex-col gap-1 text-[0.8125rem]">
            <li>
              <span className="text-faint">Prompt sent: </span>&ldquo;{it.prompt}&rdquo;
            </li>
            {it.input && (
              <li>
                <span className="text-faint">Chat input: </span>
                <span className="break-all font-mono text-[0.75rem]">{it.input}</span>
              </li>
            )}
            {it.submittedWith && (
              <li>
                <span className="text-faint">Submitted with: </span>
                {it.submittedWith}
              </li>
            )}
            {it.response !== null && (
              <li>
                <span className="text-faint">
                  Response{it.responseSeconds !== null ? ` after ${it.responseSeconds}s` : ""}
                  {it.responseReferencesPrompt !== null &&
                    (it.responseReferencesPrompt ? " · matches the test prompt" : " · not confirmed as an answer")}
                  :{" "}
                </span>
                <q className="whitespace-pre-wrap text-muted">{it.response}</q>
              </li>
            )}
          </ul>
        </Row>
        <Row label="Network" mono>
          {network.requests} requests{network.limitReached ? " · request limit reached" : ""}
          {network.blocked.length > 0 && ` · ${network.blocked.length} blocked by the sandbox`}
        </Row>
        <Row label="Conclusion">{liveTest.conclusion}</Row>
        <Row label="Evidence">
          <EvidenceLinks evidence={liveTest.evidence} />
        </Row>
      </Rows>

      {shots.length > 0 ? (
        <div className="grid gap-3 px-4 pt-4 sm:grid-cols-2 sm:px-[22px]">
          {shots.map((s) => (
            <figure key={s.key} className="min-w-0">
              <a href={s.href} target="_blank" rel="noopener noreferrer" className="block">
                {/* eslint-disable-next-line @next/next/no-img-element -- evidence screenshot served as-is from the evidence store */}
                <img
                  src={s.href}
                  alt={`Live Test screenshot: ${s.label.toLowerCase()}`}
                  loading="lazy"
                  className="w-full rounded-[10px] border border-border bg-surface-2"
                />
              </a>
              <figcaption className="mt-1 font-mono text-[0.7rem] text-faint">{s.label}</figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <div className="mx-4 mt-4 flex h-[90px] items-center justify-center rounded-[10px] border border-dashed border-border font-mono text-[0.75rem] text-faint sm:mx-[22px]">
          No screenshot was captured
        </div>
      )}

      {liveTest.log.length > 0 && (
        <details className="mx-4 mt-4 rounded-[10px] border border-border bg-surface-2 sm:mx-[22px]">
          <summary className="cursor-pointer px-3 py-2 font-mono text-[0.75rem] text-muted">
            Execution log ({liveTest.log.length} lines){logHref && " · "}
            {logHref && (
              <a href={logHref} target="_blank" rel="noopener noreferrer" className="underline hover:text-text">
                open as text
              </a>
            )}
          </summary>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-all border-t border-border px-3 py-2 font-mono text-[0.7rem] text-muted">
            {liveTest.log.join("\n")}
          </pre>
        </details>
      )}

      {liveTest.limitations.length > 0 && (
        <Limitation title="Test conditions and limitations">
          <ul className="mt-1 list-disc pl-5">
            {liveTest.limitations.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Limitation>
      )}
    </ReportCard>
  );
}

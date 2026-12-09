"use client";

import { MEMBERSHIP_LINKS, PAID_ACTIONS, SERVICES } from "@/lib/access/config";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { newRequestKey, quote, useAccess } from "@/components/access/AccessProvider";

type Field = "mint" | "url" | "github" | "programId";
type Values = Record<Field, string>;

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const FIELDS: { key: Field; label: string; placeholder: string; hint: string; mono?: boolean }[] = [
  {
    key: "mint",
    label: "Token mint",
    placeholder: "Solana mint address",
    hint: "Websites, GitHub and programs published in the token profile are found automatically.",
    mono: true,
  },
  { key: "url", label: "Project website or app", placeholder: "https://example.xyz", hint: "Used by the Website Check and Product Detection." },
  { key: "github", label: "GitHub repository", placeholder: "https://github.com/org/repo", hint: "Used by GitHub Intelligence." },
  {
    key: "programId",
    label: "Program id",
    placeholder: "Solana program address",
    hint: "Used by Usage Evidence. A program you type is shown but only counts if a project source publishes it.",
    mono: true,
  },
];

function looksLikeUrl(v: string): boolean {
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname.includes(".");
  } catch {
    return false;
  }
}

function validate(v: Values): Partial<Record<Field | "form", string>> {
  const e: Partial<Record<Field | "form", string>> = {};
  const t = (k: Field) => v[k].trim();
  if (!t("mint") && !t("url") && !t("github") && !t("programId")) e.form = "Enter at least one of the four fields.";
  if (t("mint") && !BASE58.test(t("mint"))) e.mint = "Not a valid Solana address.";
  if (t("programId") && !BASE58.test(t("programId"))) e.programId = "Not a valid Solana address.";
  if (t("url") && !looksLikeUrl(t("url"))) e.url = "Not a valid http(s) URL.";
  if (t("github")) {
    if (!looksLikeUrl(t("github"))) e.github = "Not a valid URL.";
    else if (!/^(https?:\/\/)?(www\.)?github\.com\/[^/\s]+/i.test(t("github"))) e.github = "Must be a github.com URL.";
  }
  for (const k of ["mint", "url", "github", "programId"] as Field[]) {
    if (t(k).length > 500) e[k] = "At most 500 characters.";
  }
  return e;
}

/** `initialMint` prefills the mint field (e.g. /app/verify?mint=… from Discover). */
export function RunCheckForm({ initialMint = "" }: { initialMint?: string } = {}) {
  const router = useRouter();
  const [values, setValues] = useState<Values>({ mint: initialMint, url: "", github: "", programId: "" });
  const [errors, setErrors] = useState<Partial<Record<Field | "form", string>>>({});
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [failure, setFailure] = useState<string | null>(null);
  const [liveTest, setLiveTest] = useState(false);
  const [liveUrl, setLiveUrl] = useState("");
  const [liveUrlError, setLiveUrlError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const { data: access, reload } = useAccess();
  /** A paid run waiting for the user's OK (the price is shown first). */
  const [confirming, setConfirming] = useState(false);

  const left = access?.usage.utilityChecks.remaining ?? 1;
  const mode: "free" | "review" | "live" = liveTest ? "live" : left > 0 ? "free" : "review";
  const paid = mode === "free" ? null : quote(mode === "live" ? "live_test" : "utility_review", access?.tier);
  const balance = access?.credits?.balance ?? 0;
  /** A paid run is possible only when signed in with enough credits. */
  const canPay = PAID_ACTIONS && !!paid && !!access?.signedIn && balance >= paid.price;
  const renews = access?.usage.utilityChecks.resetsAt
    ? new Date(access.usage.utilityChecks.resetsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
    : "the 1st of next month";

  useEffect(() => {
    if (!running) return;
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => () => abort.current?.abort(), []);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    // The OK for a paid run, given in the confirm step.
    const payNow = confirming;
    // A Live Test is always paid: show the cost first. With the free checks used, the run is
    // tried free first (a target already checked this month stays free) and the cost is
    // shown only if the server says the allowance is used.
    if (mode === "live" && !confirming) {
      const e0 = validate(values);
      if (liveTest && liveUrl.trim() && e0.form) delete e0.form;
      setErrors(e0);
      if (Object.keys(e0).length) return;
      setConfirming(true);
      return;
    }
    setConfirming(false);
    const e = validate(values);
    const lu = liveUrl.trim();
    // A Live Test URL alone is enough: the API then uses it as the project URL too.
    if (liveTest && lu && e.form) delete e.form;
    const luErr = liveTest && lu && (!looksLikeUrl(lu) || lu.length > 500) ? "Not a valid http(s) URL." : null;
    setErrors(e);
    setLiveUrlError(luErr);
    setFailure(null);
    if (Object.keys(e).length || luErr) return;

    const body: Partial<Values> & { liveTest?: true | string; useCredits?: true } = {};
    for (const k of Object.keys(values) as Field[]) if (values[k].trim()) body[k] = values[k].trim();
    if (liveTest) body.liveTest = lu || true;
    const charged = mode === "live" || (mode === "review" && payNow);
    if (mode === "review" && payNow) body.useCredits = true;

    setElapsed(0);
    setRunning(true);
    abort.current = new AbortController();
    try {
      const res = await fetch("/api/utility", {
        method: "POST",
        headers: { "content-type": "application/json", ...(charged ? { "idempotency-key": newRequestKey() } : {}) },
        body: JSON.stringify(body),
        signal: abort.current.signal,
      });
      const data = (await res.json().catch(() => null)) as { id?: string; message?: string; error?: string } | null;
      void reload();
      if (res.status === 429 && data?.error === "allowance_used" && mode === "review" && !payNow) {
        setRunning(false);
        if (canPay) setConfirming(true);
        else
          setFailure(
            `This month's free check is used, and this target was not checked yet this month. New targets can be checked again from ${renews}.` +
              (access?.signedIn ? "" : " Holding SKPT gives more checks per month."),
          );
        return;
      }
      if (!res.ok || !data?.id) {
        setFailure(data?.message ?? `The check could not be completed (HTTP ${res.status}).`);
        setRunning(false);
        return;
      }
      router.push(`/app/verify/${data.id}`);
    } catch (err) {
      setFailure(
        (err as Error).name === "AbortError"
          ? "Stopped waiting. The server may still finish and store this check."
          : "Network error: the check could not reach the server.",
      );
      setRunning(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="overflow-hidden rounded-[14px] border border-border bg-surface">
      <header className="border-b border-border px-4 py-4 sm:px-[22px]">
        <h2 className="font-display text-lg font-semibold">Run a Proof of Utility check</h2>
        <small className="font-mono text-[0.75rem] text-faint">Six checks{PAID_ACTIONS ? " · optional Live Test" : ""} · fill one or more fields</small>
      </header>

      <fieldset disabled={running} className="grid gap-4 px-4 py-5 sm:grid-cols-2 sm:px-[22px]">
        {FIELDS.map((f) => (
          <div key={f.key} className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={`pou-${f.key}`} className="font-mono text-[0.75rem] text-muted">
              {f.label}
            </label>
            <input
              id={`pou-${f.key}`}
              name={f.key}
              value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
              placeholder={f.placeholder}
              autoComplete="off"
              spellCheck={false}
              inputMode={f.key === "url" || f.key === "github" ? "url" : "text"}
              aria-invalid={!!errors[f.key]}
              aria-describedby={`pou-${f.key}-hint`}
              className={`w-full rounded-[9px] border bg-surface-2 px-3 py-2.5 text-[0.875rem] outline-none placeholder:text-faint focus:border-border-strong disabled:opacity-60 ${
                f.mono ? "font-mono text-[0.8125rem]" : ""
              } ${errors[f.key] ? "border-[var(--risk-high)]" : "border-border"}`}
            />
            <span id={`pou-${f.key}-hint`} className="text-[0.75rem] text-faint">
              {errors[f.key] ? <span className="text-[var(--risk-high)]">{errors[f.key]}</span> : f.hint}
            </span>
          </div>
        ))}
      </fieldset>

      {/* The Live Test is a paid run: offered only while paid actions are shown. */}
      {PAID_ACTIONS && (
      <fieldset disabled={running} className="border-t border-border px-4 py-4 sm:px-[22px]">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={liveTest}
            onChange={(e) => setLiveTest(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--accent)]"
          />
          <span className="min-w-0">
            <span className="block text-[0.875rem] font-medium">
              <span className="mr-2 font-mono text-accent">B</span>Also run a Live Test
            </span>
            <span className="block text-[0.75rem] text-faint">
              Opens the app in an isolated browser and sends one safe test question. Supported scenario: a public AI
              chat. No login, wallet or transaction. Adds up to about two minutes.
            </span>
          </span>
        </label>
        {liveTest && (
          <div className="mt-3 flex min-w-0 flex-col gap-1.5 sm:pl-7">
            <label htmlFor="pou-liveUrl" className="font-mono text-[0.75rem] text-muted">
              Page to test (optional)
            </label>
            <input
              id="pou-liveUrl"
              value={liveUrl}
              onChange={(e) => setLiveUrl(e.target.value)}
              placeholder="https://app.example.xyz/chat"
              autoComplete="off"
              spellCheck={false}
              inputMode="url"
              aria-invalid={!!liveUrlError}
              aria-describedby="pou-liveUrl-hint"
              className={`w-full rounded-[9px] border bg-surface-2 px-3 py-2.5 text-[0.875rem] outline-none placeholder:text-faint focus:border-border-strong disabled:opacity-60 ${
                liveUrlError ? "border-[var(--risk-high)]" : "border-border"
              }`}
            />
            <span id="pou-liveUrl-hint" className="text-[0.75rem] text-faint">
              {liveUrlError ? (
                <span className="text-[var(--risk-high)]">{liveUrlError}</span>
              ) : (
                "Empty: the app or demo page found by Product Detection is tested, else the project website."
              )}
            </span>
          </div>
        )}
      </fieldset>
      )}

      <div className="flex flex-col gap-3 border-t border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-[22px]">
        <div aria-live="polite" className="min-h-5 text-[0.8125rem]">
          {running ? (
            <span className="flex items-center gap-2 text-muted">
              <span aria-hidden className="size-2 animate-pulse rounded-full bg-accent" />
              {liveTest
                ? `Running checks A, C, D and the Live Test… ${elapsed}s. This can take up to four minutes; keep this page open.`
                : `Running checks A, C and D… ${elapsed}s. This can take up to two minutes; keep this page open.`}
            </span>
          ) : errors.form ? (
            <span className="text-[var(--risk-high)]">{errors.form}</span>
          ) : failure ? (
            <span role="alert" className="text-[var(--risk-high)]">
              {failure}
            </span>
          ) : confirming && paid ? (
            <span className="text-muted">
              {mode === "live" ? SERVICES.live_test.name : SERVICES.utility_review.name}:{" "}
              <span className="font-mono text-text">
                {paid.pct ? <s className="mr-1 text-faint">{paid.list}</s> : null}
                {paid.price} SC
              </span>
              {" · "}balance <span className={`font-mono ${balance < paid.price ? "text-[var(--risk-high)]" : "text-text"}`}>{balance} SC</span>.
              {" "}Charged only if a result is delivered.
              {!access?.signedIn && " Sign in with your wallet first."}
              {MEMBERSHIP_LINKS && access?.signedIn && balance < paid.price && (
                <>
                  {" "}
                  <Link href="/app/membership#buy" className="text-accent underline">
                    Buy credits
                  </Link>
                </>
              )}
            </span>
          ) : (
            <span className="text-faint">
              {mode === "free"
                ? `Free: ${left} of ${access?.usage.utilityChecks.limit ?? 1} utility checks left this month on ${access?.tier.id ?? "FREE"}. The report gets its own public link.`
                : mode === "review"
                  ? `This month's free checks are used. A target you already checked this month stays free; ${
                      canPay ? `a new one runs as a Utility Evidence Review (${paid?.price} SC).` : `new targets can be checked again from ${renews}.`
                    }`
                  : `The Live Test is a paid run (${paid?.price} SC); credits are released if SKEPTIC cannot run the test.`}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          {confirming && !running && (
            <button type="button" onClick={() => setConfirming(false)} className="rounded-[9px] border border-border px-4 py-2.5 text-sm text-muted hover:text-text">
              Cancel
            </button>
          )}
          {running && (
            <button
              type="button"
              onClick={() => abort.current?.abort()}
              className="rounded-[9px] border border-border px-4 py-2.5 text-sm text-muted hover:text-text"
            >
              Stop waiting
            </button>
          )}
          <button
            type="submit"
            disabled={running || (confirming && !canPay)}
            className="whitespace-nowrap rounded-[9px] bg-accent px-5 py-2.5 text-sm font-semibold text-[#0e0e0e] hover:brightness-110 disabled:opacity-60"
          >
            {running
              ? "Checking…"
              : paid && confirming
                ? `Confirm · ${paid.price} SC`
                : mode === "live" && paid
                  ? `Run · ${paid.price} SC`
                  : "Run check"}
          </button>
        </div>
      </div>
    </form>
  );
}

import type { CheckStatus, Classification } from "@/lib/utility/types";

/** The five Proof of Utility classifications (spec Part 2), exact names and meanings. */
export const CLASSES: { label: Classification; meaning: string; color: string }[] = [
  { label: "FUNCTIONAL EVIDENCE FOUND", meaning: "A supported function was successfully tested.", color: "var(--v-functional)" },
  {
    label: "PARTIAL EVIDENCE",
    meaning: "Some claims have supporting evidence, while others remain unverified.",
    color: "var(--v-partial)",
  },
  { label: "UNVERIFIED", meaning: "Available evidence is insufficient.", color: "var(--v-unverified)" },
  {
    label: "CONTRADICTORY EVIDENCE",
    meaning: "Observed results conflict with a specific claim.",
    color: "var(--v-contradictory)",
  },
  {
    label: "INCONCLUSIVE",
    meaning: "Reliable testing was prevented by technical or access limitations.",
    color: "var(--v-inconclusive)",
  },
];

export const classOf = (label: string) => CLASSES.find((c) => c.label === label);

/** Per-check status, as text (colour is only a second cue). */
export const CHECK_STATUS: Record<CheckStatus, { label: string; color: string }> = {
  evidence: { label: "EVIDENCE FOUND", color: "var(--v-functional)" },
  no_evidence: { label: "NO EVIDENCE FOUND", color: "var(--v-unverified)" },
  contradiction: { label: "CONFLICTS WITH A CLAIM", color: "var(--v-contradictory)" },
  blocked: { label: "COULD NOT RUN RELIABLY", color: "var(--v-inconclusive)" },
  not_applicable: { label: "NOTHING TO CHECK", color: "var(--v-unverified)" },
};

/** "2026-11-22 09:41:07 UTC" */
export function utc(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Evidence-store key (`artifacts/<name>`, Live Test screenshots and logs) → the route that serves it. */
export function artifactHref(key: string | null | undefined): string | null {
  const m = key ? /^artifacts\/([a-z0-9-]{8,80}\.(?:png|txt|json))$/.exec(key) : null;
  return m ? `/api/utility/artifacts/${m[1]}` : null;
}

/** Only http(s) links are rendered as links; anything else is shown as text. */
export function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

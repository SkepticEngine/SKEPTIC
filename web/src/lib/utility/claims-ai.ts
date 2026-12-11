/**
 * AI-assisted claim extraction (spec: "Claim extraction" for Proof of Utility).
 *
 * DeepSeek reads the text of a project's website and lists the product claims it
 * makes ("an AI trading assistant", "staking with 12% APY"…). Every claim must come
 * with a sentence quoted from the page, and a claim is kept only when that quote is
 * really on the page: the model can phrase a claim but cannot invent one. Claims are
 * recorded as untestable until a Live Test (check B) exercises them.
 *
 * Needs DEEPSEEK_API_KEY (as the report summary). Without it, or if the call fails,
 * the website check falls back to its keyword rules.
 */
import { summaryModel } from "../investigate/summary";

const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
const TIMEOUT_MS = 30_000;
const MAX_TEXT = 9_000;
const MAX_CLAIMS = 8;

export type ExtractedClaim = { claim: string; quote: string };

export type Extraction = { ok: true; claims: ExtractedClaim[]; model: string; dropped: number } | { ok: false; reason: string };

const SYSTEM = `You extract product claims from the text of a crypto project's website.

A product claim is something the project says its product does or offers that could be checked by using the product: features, apps, tools, services, integrations, supported chains, yields or rates it offers.
Not claims: price predictions, hype ("to the moon"), tokenomics percentages, team bios, roadmap items described as future plans, legal text, cookie banners, navigation labels.

Return JSON: {"claims":[{"claim":"…","quote":"…"}]}
- "claim": a short neutral description, at most 12 words, in English, starting with a noun (for example "AI chat assistant for token research").
- "quote": the exact sentence or phrase from the text that makes the claim, copied character for character, at most 200 characters.
- At most ${MAX_CLAIMS} claims, the most specific first. Merge duplicates.
- Only use the text you are given. If there are no product claims, return {"claims":[]}.`;

/** Words that make a claim read as a verdict; such claims are dropped. */
const BANNED = /\b(safe|scam\w*|legit\w*|rug\w*|honeypot\w*|fraud\w*|guarantee\w*|risk-free|trustworthy)\b/i;

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’“”]/g, "'")
    .replace(/[^a-z0-9%$.,'+ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Keeps only claims whose quote is on the page and whose wording is acceptable. */
export function validateClaims(raw: unknown, pageText: string): { claims: ExtractedClaim[]; dropped: number } {
  const list = (raw as { claims?: unknown })?.claims;
  if (!Array.isArray(list)) return { claims: [], dropped: 0 };
  const page = norm(pageText);
  const out: ExtractedClaim[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const item of list.slice(0, MAX_CLAIMS * 2)) {
    const claim = typeof item?.claim === "string" ? item.claim.replace(/\s+/g, " ").trim() : "";
    const quote = typeof item?.quote === "string" ? item.quote.replace(/\s+/g, " ").trim() : "";
    const q = norm(quote);
    const ok =
      claim.length >= 3 &&
      claim.length <= 100 &&
      claim.split(" ").length <= 14 &&
      q.length >= 8 &&
      q.split(" ").length >= 4 &&
      quote.length <= 240 &&
      page.includes(q) &&
      !BANNED.test(claim) &&
      !seen.has(claim.toLowerCase());
    if (!ok) {
      dropped++;
      continue;
    }
    seen.add(claim.toLowerCase());
    out.push({ claim, quote });
    if (out.length >= MAX_CLAIMS) break;
  }
  return { claims: out, dropped };
}

export function aiClaimsAvailable(): boolean {
  return !!process.env.DEEPSEEK_API_KEY?.trim();
}

export async function extractClaims(pageText: string, context: { host: string; title: string | null }): Promise<Extraction> {
  const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: "AI claim extraction is not configured (DEEPSEEK_API_KEY)." };
  const text = pageText.slice(0, MAX_TEXT);
  if (text.length < 80) return { ok: false, reason: "The page has too little readable text for claim extraction." };
  const model = summaryModel();
  try {
    const res = await fetch(DEEPSEEK_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 900,
        stream: false,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: `Website: ${context.host}\nTitle: ${context.title ?? "none"}\n\nText:\n${text}` },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, reason: `DeepSeek responded with HTTP ${res.status}.` };
    const body = (await res.json()) as { choices?: { message?: { content?: string | null } }[] };
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.choices?.[0]?.message?.content ?? "");
    } catch {
      return { ok: false, reason: "The AI answer was not valid JSON." };
    }
    const { claims, dropped } = validateClaims(parsed, text);
    return { ok: true, claims, model, dropped };
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { ok: false, reason: timedOut ? "DeepSeek did not answer in time." : "DeepSeek could not be reached." };
  }
}

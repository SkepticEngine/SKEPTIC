/**
 * Helpers for the /api/auth route handlers.
 */

/** The origin the browser is on, from the request's own URL / Host header. */
export function requestOrigin(request: Request): URL {
  return new URL(new URL(request.url).origin);
}

/**
 * Rejects cross-site POSTs. Browsers always send `Origin` on POST fetches;
 * a missing header is allowed only for non-browser clients (scripts, tests),
 * which cannot carry a victim's cookies anyway.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return origin === requestOrigin(request).origin;
}

export function jsonError(status: number, error: string, message: string) {
  return Response.json({ error, message }, { status, headers: { "cache-control": "no-store" } });
}

/** Largest JSON body a route reads by default (a saved report raises it). */
export const MAX_JSON_BYTES = 256 * 1024;

/**
 * Parses a JSON object body, or returns null. Bodies over `maxBytes` are refused
 * without being parsed (declared size first, then the bytes actually read).
 */
export async function readJson(request: Request, maxBytes = MAX_JSON_BYTES): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return null;
  try {
    const text = await request.text();
    if (text.length > maxBytes) return null;
    const body = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

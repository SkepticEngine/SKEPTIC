/** X refused this post for good, or may have posted it: never tried again. */
export class XError extends Error {
  readonly name: string = "XError";
}

/** Nothing was posted and the cause is on our side (limits, credits, sign-in): wait, then try again. */
export class XPauseError extends XError {
  readonly name = "XPauseError";
  constructor(
    message: string,
    readonly waitMs: number,
  ) {
    super(message);
  }
}

// 403 means "not this post" (deleted, blocked, duplicate text) unless it is about the app or its balance.
const APP_PROBLEM = /credit|spend|usage cap|client-not-enrolled|client-forbidden|unsupported-authentication|oauth|scope|app permission/i;

export async function xError(what: string, res: Response): Promise<XError> {
  const body = (await res.text().catch(() => "")).slice(0, 2_000);
  let reason = "";
  try {
    const j = JSON.parse(body) as { title?: string; detail?: string; error?: string; error_description?: string };
    reason = [j.title, j.detail, j.error, j.error_description].filter(Boolean).join(": ");
  } catch {
    // not JSON: the status says enough
  }
  const message = `${what}: X answered HTTP ${res.status}${reason ? ` (${reason.slice(0, 300)})` : ""}`;
  if (res.status === 429) {
    const reset = Number(res.headers.get("x-rate-limit-reset")) * 1000 - Date.now();
    return new XPauseError(message, Math.min(Math.max(reset || 0, 60_000), 60 * 60_000));
  }
  if (res.status === 401 || res.status === 402 || (res.status === 403 && APP_PROBLEM.test(body))) return new XPauseError(message, 10 * 60_000);
  return new XError(message);
}

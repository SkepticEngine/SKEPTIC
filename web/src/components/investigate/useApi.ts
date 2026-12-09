"use client";

import { useCallback, useEffect, useState } from "react";

export type ApiError = { code: string; message: string; status: number };

export type ApiState<T> =
  | { phase: "loading" }
  | { phase: "error"; error: ApiError }
  | { phase: "ok"; data: T };

/**
 * GET a JSON endpoint once per URL. The APIs answer errors as `{ error, message }`.
 * Each panel calls its own endpoint, so a slow or failed one never blocks another.
 */
export function useApi<T>(url: string | null): ApiState<T> & { retry: () => void } {
  const [state, setState] = useState<{ url: string | null; attempt: number; value: ApiState<T> }>({
    url,
    attempt: 0,
    value: { phase: "loading" },
  });
  const [attempt, setAttempt] = useState(0);

  // Reset to loading when the URL or attempt changes (derived during render, not in an effect).
  if (state.url !== url || state.attempt !== attempt) {
    setState({ url, attempt, value: { phase: "loading" } });
  }

  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    const done = (value: ApiState<T>) => {
      if (!ctrl.signal.aborted) setState({ url, attempt, value });
    };
    fetch(url, { signal: ctrl.signal, cache: "no-store" })
      .then(async (res) => {
        const body: unknown = await res.json().catch(() => null);
        if (res.ok && body && typeof body === "object") return done({ phase: "ok", data: body as T });
        const b = (body ?? {}) as { error?: string; message?: string };
        done({
          phase: "error",
          error: {
            code: b.error ?? "http_error",
            message: b.message ?? `The server answered ${res.status} ${res.statusText || ""}`.trim() + ".",
            status: res.status,
          },
        });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        done({
          phase: "error",
          error: { code: "network", message: e instanceof Error ? e.message : "The request failed.", status: 0 },
        });
      });
    return () => ctrl.abort();
  }, [url, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state.value, retry };
}

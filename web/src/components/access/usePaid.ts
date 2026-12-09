"use client";

import { useCallback, useState } from "react";
import type { ApiState } from "@/components/investigate/useApi";
import { useAccess } from "./AccessProvider";

/**
 * A paid request, started only from a click (never from an effect, so it can never be
 * sent twice by a re-render). The request key travels as the Idempotency-Key header:
 * the server will not charge the same key twice.
 */
export function usePaid<T>() {
  const { reload } = useAccess();
  const [state, setState] = useState<ApiState<T> | null>(null);

  const run = useCallback(
    async (url: string, key: string, init: { method?: "GET" | "POST"; body?: unknown } = {}): Promise<T | null> => {
      setState({ phase: "loading" });
      try {
        const res = await fetch(url, {
          method: init.method ?? "GET",
          headers: { "idempotency-key": key, ...(init.body ? { "content-type": "application/json" } : {}) },
          body: init.body ? JSON.stringify(init.body) : undefined,
          cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
        if (!res.ok || !body) {
          setState({
            phase: "error",
            error: { code: body?.error ?? "http_error", message: body?.message ?? `The request failed (${res.status}).`, status: res.status },
          });
          return null;
        }
        setState({ phase: "ok", data: body });
        return body;
      } catch (e) {
        setState({ phase: "error", error: { code: "network", message: e instanceof Error ? e.message : "The request failed.", status: 0 } });
        return null;
      } finally {
        void reload();
      }
    },
    [reload],
  );

  return { state, run, reset: () => setState(null) };
}

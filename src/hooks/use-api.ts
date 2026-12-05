"use client";

import { useCallback, useEffect, useState } from "react";

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/**
 * Fetches JSON, cancelling stale requests. Background refreshes keep the previous
 * data on screen; a URL change never shows data from another URL.
 */
export function useApi<T>(url: string | null, refreshMs?: number): ApiState<T> {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null; loading: boolean }>({
    url: null,
    data: null,
    error: null,
    loading: false,
  });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    setState((s) => ({ url, data: s.url === url ? s.data : null, error: s.url === url ? s.error : null, loading: true }));
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok || !body) throw new Error(body?.error ?? `Request failed (HTTP ${res.status}).`);
        setState({ url, data: body as T, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const message = err instanceof TypeError ? "Network error. Check your connection." : (err as Error).message;
        setState((s) => ({ ...s, error: message, loading: false }));
      });
    return () => controller.abort();
  }, [url, tick]);

  useEffect(() => {
    if (!refreshMs || !url) return;
    const id = setInterval(() => {
      if (!document.hidden) reload();
    }, refreshMs);
    return () => clearInterval(id);
  }, [refreshMs, url, reload]);

  const current = state.url === url;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: url != null && (!current || state.loading),
    reload,
  };
}

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errMsg } from "../api";

export interface PollState<T> {
  data: T | null;
  error: string | null;
  status: number | null;
  loading: boolean;
  refresh: () => void;
}

/** Poll an async getter. `intervalMs = 0` → fetch once (and on refresh / deps change).
 * `enabled = false` pauses polling and clears nothing (last real value stays, flagged stale by caller). */
export function usePoll<T>(fn: () => Promise<T>, intervalMs: number, deps: unknown[], enabled = true): PollState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const [nonce, setNonce] = useState(0);
  const refresh = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    let timer: number | undefined;
    const run = async () => {
      setLoading(true);
      try {
        const d = await fnRef.current();
        if (stop) return;
        setData(d);
        setError(null);
        setStatus(200);
      } catch (e) {
        if (stop) return;
        setError(errMsg(e));
        setStatus(e instanceof ApiError ? e.status : null);
      } finally {
        if (!stop) setLoading(false);
      }
      if (!stop && intervalMs > 0) timer = window.setTimeout(run, intervalMs);
    };
    run();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, enabled, intervalMs, nonce]);

  return { data, error, status, loading, refresh };
}

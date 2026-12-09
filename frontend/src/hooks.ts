import { useCallback, useEffect, useRef, useState } from "react";

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fn()
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Something went wrong.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  return { data, loading, error, reload, setData };
}

export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * Like useAsync, but refreshes in the background on an interval.
 * `loading` is only true for the first load (or a dependency change), so live
 * panels can update without flashing a skeleton over the existing scores.
 */
export function usePollingAsync<T>(
  fn: () => Promise<T>,
  deps: unknown[] = [],
  intervalMs = 15000,
  enabled = true,
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const loadRef = useRef<(quiet: boolean) => void>(() => {});

  useEffect(() => {
    let active = true;
    let inFlight = false;

    const load = async (quiet: boolean) => {
      if (inFlight) return;
      inFlight = true;
      if (quiet) setRefreshing(true);
      else setLoading(true);
      try {
        const result = await fnRef.current();
        if (active) {
          setData(result);
          setError(null);
          setLastUpdated(new Date());
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Something went wrong.");
      } finally {
        inFlight = false;
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };

    loadRef.current = (quiet) => void load(quiet);
    void load(false);

    const onVisible = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    const timer =
      enabled && intervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState === "visible") void load(true);
          }, intervalMs)
        : undefined;

    return () => {
      active = false;
      if (timer) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, intervalMs, enabled, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const refresh = useCallback(() => loadRef.current(true), []);

  return { data, loading, refreshing, error, lastUpdated, reload, refresh };
}

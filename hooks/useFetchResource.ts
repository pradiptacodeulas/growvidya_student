import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "../context/AuthContext";

interface UseFetchResourceOptions<T> {
  initialData: T;
  fallbackError?: string;
  enabled?: boolean;
}

/**
 * Shared hook that replaces duplicated loading / refreshing / error / AbortController
 * boilerplate across student feature screens and safely clears loading when unauthenticated.
 */
export function useFetchResource<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  options: UseFetchResourceOptions<T>
) {
  const { token } = useAuth();
  const { initialData, fallbackError = "Failed to load data.", enabled = true } = options;

  const [data, setData] = useState<T>(initialData);
  const [loading, setLoading] = useState<boolean>(Boolean(token && enabled));
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  const abortControllerRef = useRef<AbortController | null>(null);
  const fetcherRef = useRef(fetcher);
  const isMountedRef = useRef(true);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  const load = useCallback(
    async (isRefresh = false) => {
      abortControllerRef.current?.abort();

      if (!token || !enabled) {
        if (isMountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const result = await fetcherRef.current(controller.signal);
        if (controller.signal.aborted || !isMountedRef.current) return;
        setData(result);
      } catch (err: any) {
        if (err?.aborted || err?.name === "AbortError" || !isMountedRef.current) return;
        setError(err?.message || fallbackError);
      } finally {
        if (!controller.signal.aborted && isMountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [token, enabled, fallbackError]
  );

  useEffect(() => {
    if (token && enabled) {
      load(false);
    } else {
      abortControllerRef.current?.abort();
      setLoading(false);
      setRefreshing(false);
    }
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [token, enabled, load]);

  const refresh = useCallback(() => load(true), [load]);
  const retry = useCallback(() => load(false), [load]);

  return {
    data,
    setData,
    loading,
    refreshing,
    error,
    setError,
    load,
    refresh,
    retry,
  };
}

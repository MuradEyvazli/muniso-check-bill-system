"use client";

import { useEffect, useRef, useCallback, useState } from "react";

/**
 * Belirtilen aralıkta fetcher'ı çağırır. Sekme arka plandayken durur, sekme geri
 * görünür olunca hemen yeniler. Veri bir önceki yanıtla aynıysa state güncellenmez —
 * böylece her tick'te tüm sayfa gereksiz yere yeniden çizilmez (takılmanın ana nedeni).
 */
export function usePolling(fetcher, intervalMs = 4000, deps = []) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const lastRef = useRef("");
  const busyRef = useRef(false);

  const tick = useCallback(async () => {
    if (busyRef.current) return; // yavaş yanıt varken yenisini üst üste bindirme
    busyRef.current = true;
    try {
      const result = await fetcher();
      const key = JSON.stringify(result);
      if (key !== lastRef.current) {
        lastRef.current = key;
        setData(result);
      }
      setError((e) => (e ? null : e));
    } catch (err) {
      setError(err);
    } finally {
      busyRef.current = false;
      setLoading((l) => (l ? false : l));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    lastRef.current = "";
    tick();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") tick();
    }, intervalMs);
    const onVisible = () => document.visibilityState === "visible" && tick();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, intervalMs]);

  return { data, error, loading, refresh: tick };
}

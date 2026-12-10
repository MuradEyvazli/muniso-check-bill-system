"use client";

import { useEffect, useState, useCallback } from "react";

// Her sayfa geçişinde /api/auth/me'yi yeniden çağırmamak için modül düzeyinde kısa
// süreli önbellek (60 sn) ve eşzamanlı isteklerin birleştirilmesi.
let cache = { user: undefined, at: 0, promise: null };

async function fetchUser(force) {
  if (!force && cache.user !== undefined && Date.now() - cache.at < 60000) return cache.user;
  if (cache.promise) return cache.promise;
  cache.promise = fetch("/api/auth/me")
    .then((r) => r.json())
    .then((d) => (d.ok ? d.data.user : null))
    .catch(() => null)
    .then((user) => {
      cache = { user, at: Date.now(), promise: null };
      return user;
    });
  return cache.promise;
}

export function useCurrentUser() {
  const [user, setUser] = useState(cache.user === undefined ? null : cache.user);
  const [loading, setLoading] = useState(cache.user === undefined);

  const load = useCallback(async (force = false) => {
    const u = await fetchUser(force);
    setUser(u);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { user, loading, reload: () => load(true) };
}

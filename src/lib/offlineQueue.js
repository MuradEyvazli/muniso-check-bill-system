import { useEffect, useState } from "react";

// Çevrimdışı işlem kuyruğu (localStorage). Şimdilik: masa açma ve ürün ekleme.
// İnternet gelince sırayla, bir kez ve kendiliğinden sunucuya gönderilir.

const KEY = "muniso_outbox_v1";
const MAP_KEY = "muniso_outbox_idmap_v1";
const FAILED_KEY = "muniso_outbox_failed_v1";
const listeners = new Set();
let flushing = false;

const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* depolama dolu/kapalı */
  }
};
const emit = () => listeners.forEach((fn) => fn());

export const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const isTempId = (id) => typeof id === "string" && id.startsWith("tmp:");

export function getQueue() {
  return typeof window === "undefined" ? [] : read(KEY, []);
}
export function getFailed() {
  return typeof window === "undefined" ? [] : read(FAILED_KEY, []);
}
export function clearFailed() {
  write(FAILED_KEY, []);
  emit();
}
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function enqueue(op) {
  const q = getQueue();
  q.push({ id: uid(), ts: Date.now(), ...op });
  write(KEY, q);
  emit();
  return q[q.length - 1];
}

// "tmp:xyz" -> gerçek adisyon id'si (senkronizasyondan sonra)
export function resolveTicketId(ref) {
  if (!isTempId(ref)) return ref;
  return read(MAP_KEY, {})[ref] || null;
}

function isNetworkError(err) {
  return err?.name === "AbortError" || err instanceof TypeError || err?.isNetwork;
}

export async function timedFetch(url, opts = {}, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

async function send(url, method, body) {
  const doFetch = () =>
    timedFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  let res = await doFetch();
  if (res.status === 401) {
    const r = await timedFetch("/api/auth/refresh", { method: "POST" });
    if (r.ok) res = await doFetch();
  }
  if ([502, 503, 504].includes(res.status)) {
    const e = new Error("Sunucuya ulaşılamadı");
    e.isNetwork = true;
    throw e;
  }
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && json.ok !== false, status: res.status, json };
}

export async function flush() {
  if (flushing || typeof window === "undefined") return;
  flushing = true;
  try {
    let q = getQueue();
    while (q.length) {
      const op = q[0];
      try {
        if (op.type === "createTicket") {
          const r = await send("/api/tickets", "POST", { orderType: "masa", tableId: op.tableId });
          let realId = r.ok ? r.json.data.ticket._id : null;
          if (!realId && r.status === 409) {
            // Masada zaten açık adisyon var (örn. başka cihaz açtı) — ona ekleriz.
            const t = await send(`/api/tables/${op.tableId}`, "GET");
            realId = t.json?.data?.ticket?._id || null;
          }
          if (!realId) throw Object.assign(new Error(r.json?.error || "Masa açılamadı"), { fatal: true });
          write(MAP_KEY, { ...read(MAP_KEY, {}), [op.tmpId]: realId });
        } else if (op.type === "addItem") {
          const ticketId = resolveTicketId(op.ticketRef);
          if (!ticketId) throw Object.assign(new Error("Adisyon bulunamadı"), { fatal: true });
          const r = await send(`/api/tickets/${ticketId}/items`, "POST", { ...op.payload, clientOpId: op.id });
          if (!r.ok) throw Object.assign(new Error(r.json?.error || "Ürün eklenemedi"), { fatal: true });
        }
        q = getQueue().filter((x) => x.id !== op.id);
        write(KEY, q);
        emit();
      } catch (err) {
        if (isNetworkError(err)) break; // internet yok — sonra tekrar dene
        // Sunucu işlemi reddetti (ör. ürün kapalı): kuyruğu tıkama, kullanıcıya göster.
        write(FAILED_KEY, [...getFailed(), { ...op, error: err.message }]);
        q = getQueue().filter((x) => x.id !== op.id);
        write(KEY, q);
        emit();
      }
    }
    if (!getQueue().length) write(MAP_KEY, {});
  } finally {
    flushing = false;
    emit();
    window.dispatchEvent(new CustomEvent("outbox:flushed"));
  }
}

export { isNetworkError };

export function useOutbox() {
  const [state, setState] = useState({ queue: [], failed: [] });
  useEffect(() => {
    const update = () => setState({ queue: getQueue(), failed: getFailed() });
    update();
    const unsub = subscribe(update);
    window.addEventListener("storage", update);
    return () => {
      unsub();
      window.removeEventListener("storage", update);
    };
  }, []);
  return state;
}

export function clearOfflineCaches() {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "CLEAR" });
  } catch {
    /* yok say */
  }
}

// Sayfanın HTML'ini ve JS/CSS dosyalarını servis çalışanının önbelleğine al.
export async function warmPage(url) {
  try {
    const res = await fetch(url, { headers: { Accept: "text/html" } });
    if (!res.ok) return;
    const html = await res.clone().text();
    const urls = [...new Set(html.match(/\/_next\/static\/[^"'\\\s<>]+\.(?:js|css)/g) || [])];
    navigator.serviceWorker?.controller?.postMessage({ type: "CACHE_URLS", urls });
  } catch {
    /* internet yoksa zaten gerek yok */
  }
}

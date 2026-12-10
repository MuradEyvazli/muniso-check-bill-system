"use client";

import { useEffect, useState } from "react";
import { WifiOff, RefreshCw, X, AlertTriangle } from "lucide-react";
import { flush, useOutbox, clearFailed } from "@/lib/offlineQueue";

// Servis çalışanını kaydeder, kuyruğu internet gelince boşaltır ve durumu gösterir.
export default function OfflineManager() {
  const [online, setOnline] = useState(true);
  const { queue, failed } = useOutbox();

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      flush();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          // Şu an yüklü olan tüm JS/CSS dosyalarını çevrimdışı için sakla.
          const urls = performance
            .getEntriesByType("resource")
            .map((r) => new URL(r.name).pathname)
            .filter((p) => p.startsWith("/_next/static/"));
          (reg.active || navigator.serviceWorker.controller)?.postMessage({ type: "CACHE_URLS", urls });
        })
        .catch(() => {});
    }

    flush();
    const timer = setInterval(() => {
      if (navigator.onLine) flush();
    }, 8000);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      clearInterval(timer);
    };
  }, []);

  const pending = queue.length;
  if (online && pending === 0 && failed.length === 0) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 items-center max-w-[92vw]">
      {!online && (
        <div className="flex items-center gap-2 rounded-full border-2 border-edge bg-gold-light text-deep px-4 py-2 text-sm font-bold shadow-pop">
          <WifiOff size={16} />
          İnternet yok — siparişler kaydediliyor{pending ? ` (${pending} bekliyor)` : ""}
        </div>
      )}
      {online && pending > 0 && (
        <div className="flex items-center gap-2 rounded-full border-2 border-edge bg-paper text-deep px-4 py-2 text-sm font-bold shadow-pop">
          <RefreshCw size={16} className="animate-spin" />
          Senkronize ediliyor… ({pending})
        </div>
      )}
      {failed.length > 0 && (
        <div className="rounded-2xl border-2 border-edge bg-burgundy text-white px-4 py-3 text-sm shadow-pop max-w-sm">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle size={16} /> {failed.length} işlem gönderilemedi
            <button onClick={clearFailed} className="ml-auto" aria-label="Kapat">
              <X size={16} />
            </button>
          </div>
          <ul className="mt-1 text-xs opacity-90 list-disc pl-4">
            {failed.slice(0, 4).map((f) => (
              <li key={f.id}>
                {f.label || (f.type === "createTicket" ? "Masa açma" : "Ürün ekleme")}: {f.error}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

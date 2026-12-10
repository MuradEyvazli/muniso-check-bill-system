"use client";

import { useRouter } from "next/navigation";
import { clearOfflineCaches } from "@/lib/offlineQueue";
import { useEffect, useState } from "react";
import Badge from "@/components/ui/Badge";
import { ROLE_LABELS } from "@/lib/constants";

export default function Topbar({ user, title }) {
  const router = useRouter();
  const [now, setNow] = useState(new Date());
  const [shift, setShift] = useState(undefined);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000 * 30);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadShift() {
      try {
        const res = await fetch("/api/shifts?active=true");
        const data = await res.json();
        if (active) setShift(data.ok ? data.data.shift : null);
      } catch {
        if (active) setShift(null);
      }
    }
    loadShift();
    const timer = setInterval(loadShift, 15000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    clearOfflineCaches();
    router.push("/login");
    router.refresh();
  }

  const dateStr = now.toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
  const timeStr = now.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

  // Saate göre değişen kişisel karşılama — sadece isim değil, günün o anına uygun
  // bir selamlama ile üst barı biraz daha "canlı" hissettiriyor.
  const hour = now.getHours();
  const greeting = hour < 6 ? "İyi geceler" : hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";
  const firstName = (user?.name || "").trim().split(/\s+/)[0];

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-5 py-3 bg-ink border-b-2 border-edge relative">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo/yegane-logo.png"
          alt="Yegane Pilav"
          className="sm:hidden w-9 h-9 rounded-xl2 shadow-[0_0_0_1px_rgba(201,162,39,0.35)] object-cover"
        />
        <div>
          <h1 className="font-display text-white text-2xl leading-none">{title}</h1>
          <p className="text-white/40 text-xs">
            {dateStr} · {timeStr}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3">
        {shift === null && (
          <Badge tone="danger">Vardiya Kapalı</Badge>
        )}
        {shift && (
          <Badge tone="success">Vardiya Açık</Badge>
        )}
        <button
          onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
          className="hidden md:flex items-center gap-2 rounded-xl border-2 border-edge/30 px-3 py-2 text-xs font-bold text-white/50 hover:border-edge hover:text-white transition-colors"
        >
          Ara <kbd className="rounded border border-edge/40 px-1 text-[10px]">⌘K</kbd>
        </button>
        <div className="text-right hidden sm:block">
          <div className="text-gold text-[10px] font-extrabold uppercase tracking-[0.14em] leading-none">
            {greeting}{firstName ? `, ${firstName}` : ""}
          </div>
          <div className="text-white text-sm font-semibold leading-none mt-1.5">{user?.name}</div>
          <div className="text-white/40 text-xs leading-none mt-1">
            {ROLE_LABELS[user?.role] || user?.role}
          </div>
        </div>
        <button
          onClick={logout}
          className="tap-target rounded-2xl border-2 border-edge px-4 font-bold text-white hover:bg-gold-light hover:text-deep text-sm transition-colors"
        >
          Çıkış
        </button>
      </div>
    </header>
  );
}

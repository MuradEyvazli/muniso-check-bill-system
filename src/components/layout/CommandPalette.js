"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clearOfflineCaches } from "@/lib/offlineQueue";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { CornerDownLeft, LogOut, Search } from "lucide-react";
import { NAV_ITEMS } from "./Sidebar";

// Cmd/Ctrl + K ile açılan hızlı komut paleti: sayfalar arasında klavyeyle gezin.
export default function CommandPalette({ user }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);

  const commands = useMemo(() => {
    const nav = NAV_ITEMS.filter((i) => i.roles.includes(user?.role)).map((i) => ({
      id: i.href,
      label: i.label,
      hint: i.group === "yonetim" ? "Yönetim" : "Genel",
      icon: i.icon,
      run: () => router.push(i.href),
    }));
    return [
      ...nav,
      {
        id: "logout",
        label: "Çıkış yap",
        hint: "Oturum",
        icon: LogOut,
        run: async () => {
          await fetch("/api/auth/logout", { method: "POST" });
          clearOfflineCaches();
          router.push("/login");
          router.refresh();
        },
      },
    ];
  }, [user, router]);

  const results = commands.filter((c) => c.label.toLocaleLowerCase("tr").includes(q.toLocaleLowerCase("tr")));

  useEffect(() => {
    function onKey(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setQ("");
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  function run(c) {
    setOpen(false);
    c.run();
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center pt-[15vh] px-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="relative w-full max-w-md card overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 border-b-2 border-edge">
              <Search size={18} className="opacity-50" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setIdx((i) => Math.min(i + 1, results.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setIdx((i) => Math.max(i - 1, 0));
                  } else if (e.key === "Enter" && results[idx]) run(results[idx]);
                }}
                placeholder="Sayfa veya komut ara…"
                className="flex-1 bg-transparent py-4 outline-none font-semibold placeholder-white/35"
              />
              <kbd className="text-[10px] font-extrabold border-2 border-edge rounded-md px-1.5 py-0.5 opacity-60">ESC</kbd>
            </div>
            <div className="p-2 max-h-72 overflow-y-auto">
              {results.map((c, i) => {
                const Icon = c.icon;
                return (
                  <button
                    key={c.id}
                    onMouseEnter={() => setIdx(i)}
                    onClick={() => run(c)}
                    className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${i === idx ? "bg-gold-light text-deep" : ""}`}
                  >
                    <Icon size={17} />
                    <span className="font-bold text-sm flex-1">{c.label}</span>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-50">{c.hint}</span>
                    {i === idx && <CornerDownLeft size={14} />}
                  </button>
                );
              })}
              {results.length === 0 && <p className="text-center text-sm opacity-50 py-6">Sonuç yok</p>}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

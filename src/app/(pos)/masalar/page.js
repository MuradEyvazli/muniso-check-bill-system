"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Plus } from "lucide-react";
import { usePolling } from "@/hooks/usePolling";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import TableCard from "@/components/floor-plan/TableCard";
import AddTableModal from "@/components/floor-plan/AddTableModal";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { formatCurrency } from "@/lib/format";
import { enqueue, isNetworkError, timedFetch, uid, useOutbox, warmPage } from "@/lib/offlineQueue";

async function fetchJson(url, opts) {
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error);
  return data.data;
}

export default function MasalarPage() {
  const router = useRouter();
  const { user } = useCurrentUser();
  const [activeHall, setActiveHall] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [creating, setCreating] = useState(null);

  const { data: hallsData } = usePolling(() => fetchJson("/api/halls"), 30000, []);
  const { data: tablesData, refresh } = usePolling(() => fetchJson("/api/tables"), 4000, []);
  const { data: todayData } = usePolling(() => fetchJson("/api/reports/today"), 20000, []);

  const halls = hallsData?.halls || [];
  const { queue } = useOutbox();
  // Çevrimdışı açılmış masalar sunucuda henüz yok — ekranda "dolu" göster.
  const tables = useMemo(() => {
    const base = tablesData?.tables || [];
    const pendingIds = new Set(queue.filter((o) => o.type === "createTicket" || o.type === "addItem").map((o) => o.tableId));
    if (!pendingIds.size) return base;
    return base.map((t) => (pendingIds.has(t._id) && t.status === "bos" ? { ...t, status: "dolu" } : t));
  }, [tablesData, queue]);

  // Her masa sayfasını bir kez önceden önbelleğe al — internet kesilince açılabilsin.
  useEffect(() => {
    if (!tablesData?.tables?.length) return;
    if (sessionStorage.getItem("muniso_warmed")) return;
    sessionStorage.setItem("muniso_warmed", "1");
    const ids = tablesData.tables.map((t) => t._id);
    (async () => {
      for (const id of ids) {
        await warmPage(`/masalar/${id}`);
        fetch(`/api/tables/${id}`).catch(() => {});
      }
    })();
  }, [tablesData]);
  const todayRevenue = todayData?.totalRevenue ?? null;

  const currentHallId = activeHall || halls[0]?._id;
  // Masa adları "S1", "S2" ... gibi salon kısaltmalı saklanıyor — metin sırasına göre
  // değil (S1, S10, S11...) sondaki sayıya göre (1, 2, 3...) sıralanmalı.
  const tableNum = (name) => {
    const match = String(name || "").match(/\d+/);
    return match ? Number(match[0]) : 0;
  };
  const visibleTables = tables
    .filter((t) => t.hallId === currentHallId)
    .sort((a, b) => tableNum(a.name) - tableNum(b.name));

  const doluCount = tables.filter((t) => t.status !== "bos").length;
  const odemeBekleyenCount = tables.filter((t) => t.status === "odeme_bekliyor").length;
  const acikTutar = tables.reduce((sum, t) => sum + (t.openAmount || 0), 0);

  const handleTableClick = useCallback(async (table) => {
    if (table.status === "bos") {
      setCreating(table._id);
      try {
        const res = await timedFetch("/api/tickets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderType: "masa", tableId: table._id }),
        }, 6000);
        if ([502, 503, 504].includes(res.status)) throw Object.assign(new Error("offline"), { isNetwork: true });
        const json = await res.json();
        if (!json.ok) throw new Error(json.error);
        router.push(`/masalar/${table._id}`);
      } catch (err) {
        if (isNetworkError(err)) {
          // İnternet yok: masayı çevrimdışı aç, bağlantı gelince otomatik gönderilir.
          const pending = queue.find((o) => o.type === "createTicket" && o.tableId === table._id);
          if (!pending) enqueue({ type: "createTicket", tableId: table._id, tmpId: `tmp:${uid()}`, label: `${table.name} masası açma` });
          router.push(`/masalar/${table._id}`);
        } else {
          alert(err.message);
        }
      } finally {
        setCreating(null);
      }
    } else {
      router.push(`/masalar/${table._id}`);
    }
  }, [router, queue]);

  const isAdmin = user?.role === "admin";
  const currentHall = halls.find((h) => h._id === currentHallId);

  return (
    <div className="flex flex-col gap-8">
      {/* Poster tarzı özet bloğu */}
      <div className="relative overflow-hidden rounded-[28px] border-2 border-edge bg-gold-light text-deep p-6 sm:p-9 shadow-pop">
        <div className="pointer-events-none absolute -right-10 -top-10 w-56 h-56 rounded-full bg-burgundy" aria-hidden />
        <div className="pointer-events-none absolute right-24 -bottom-16 w-40 h-40 rounded-full border-[14px] border-deep/90" aria-hidden />
        <div className="relative flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-extrabold tracking-[0.3em] uppercase mb-3">Yegane Pilavcısı</p>
            <h2 className="font-display text-5xl sm:text-7xl leading-[0.9]">{currentHall?.name || "Salon"}</h2>
            <p className="text-sm font-semibold mt-4 opacity-70">
              {tables.length} masadan {doluCount} tanesi dolu
              {odemeBekleyenCount > 0 && ` · ${odemeBekleyenCount} ödeme bekliyor`}
            </p>
          </div>
          <div className="flex gap-3 sm:pr-24">
            <StatColumn label="Dolu" value={`${doluCount}/${tables.length}`} />
            <StatColumn label="Açık Tutar" value={<AnimatedNumber value={acikTutar} format={formatCurrency} />} />
            <StatColumn
              label="Bugünkü Ciro"
              value={todayRevenue === null ? "…" : <AnimatedNumber value={todayRevenue} format={formatCurrency} />}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-ink-border pb-4">
        {halls.length > 1 &&
          halls.map((hall) => {
            const active = currentHallId === hall._id;
            return (
              <button
                key={hall._id}
                onClick={() => setActiveHall(hall._id)}
                className={`tap-target relative pb-1 text-sm font-semibold tracking-wide transition-colors ${
                  active ? "text-white" : "text-white/40 hover:text-white/70"
                }`}
              >
                {hall.name}
                {active && (
                  <motion.div
                    layoutId="masalar-hall-tab"
                    className="absolute left-0 right-0 -bottom-[1px] h-0.5 bg-burgundy"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                )}
              </button>
            );
          })}
        {isAdmin && (
          <button
            onClick={() => setAddOpen(true)}
            className="tap-target ml-auto flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold/80 hover:text-gold transition-colors"
          >
            <Plus size={14} strokeWidth={2.5} />
            Masa Ekle
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
        {visibleTables.map((table, idx) => (
          <div key={table._id} style={{ "--i": idx }} className={`pop-in ${creating === table._id ? "opacity-50 pointer-events-none" : ""}`}>
            <TableCard table={table} onSelect={handleTableClick} />
          </div>
        ))}
        {visibleTables.length === 0 && (
          <p className="text-white/40 col-span-full py-10 text-center">
            Bu salonda masa bulunmuyor.
          </p>
        )}
      </div>

      {isAdmin && currentHallId && (
        <AddTableModal
          open={addOpen}
          onClose={() => setAddOpen(false)}
          hallId={currentHallId}
          onCreated={refresh}
        />
      )}
    </div>
  );
}

function StatColumn({ label, value }) {
  return (
    <div className="rounded-2xl border-2 border-edge bg-paper px-4 py-3 min-w-[92px] shadow-[0_3px_0_0_rgb(23_19_15)]">
      <div className="font-display text-2xl sm:text-3xl leading-none">{value}</div>
      <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] opacity-55 mt-1.5">{label}</div>
    </div>
  );
}

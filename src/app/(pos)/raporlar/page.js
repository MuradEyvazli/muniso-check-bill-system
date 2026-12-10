"use client";

import { Fragment, useState, useEffect, useMemo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Wallet, Receipt, CreditCard, Clock, Sparkles } from "lucide-react";
import { usePolling } from "@/hooks/usePolling";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { SkeletonBlock } from "@/components/ui/Skeleton";
import PageHeader from "@/components/ui/PageHeader";
import RevenueTrendChart from "@/components/charts/RevenueTrendChart";
import PaymentMethodDonut from "@/components/charts/PaymentMethodDonut";
import { formatCurrency } from "@/lib/format";

async function fetchJson(url, opts) {
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error);
  return data.data;
}

function displayDate(dateStr) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString("tr-TR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    weekday: "long",
  });
}

// Bir önceki güne göre yüzde değişimi hesaplar — baseline 0 veya yoksa null
// döner (rozet o zaman hiç gösterilmez, "%∞" gibi anlamsız bir şey görünmesin).
function percentDelta(current, previous) {
  if (previous === null || previous === undefined || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

function yesterdayStr(dateStr) {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() - 1);
  return d.toISOString().slice(0, 10);
}

export default function RaporlarPage() {
  const { user, loading: userLoading } = useCurrentUser();

  if (userLoading) return null;

  if (user && user.role !== "admin") {
    return (
      <div className="card p-8 max-w-xl text-center mx-auto mt-10">
        <div className="text-3xl mb-3">🔒</div>
        <h2 className="text-white font-bold text-lg mb-2">Yetkiniz Yok</h2>
        <p className="text-white/50 text-sm">Raporlar bölümü sadece yöneticiler içindir.</p>
      </div>
    );
  }

  return <ReportsContent />;
}

const TABS = [
  { key: "genel", label: "Genel Bakış" },
  { key: "satis", label: "Satışlar" },
  { key: "urun", label: "Ürünler" },
  { key: "zaman", label: "Zaman Analizi" },
  { key: "gecmis", label: "Geçmiş" },
];

function ReportsContent() {
  const [tab, setTab] = useState("genel");
  const { data: today, refresh: refreshToday } = usePolling(() => fetchJson("/api/reports/today"), 15000, []);
  const { data: insights } = usePolling(() => fetchJson("/api/reports/insights?days=30"), 60000, []);

  const [viewDate, setViewDate] = useState(null); // null = bugün (canlı)
  const [days, setDays] = useState([]);
  const [daysLoaded, setDaysLoaded] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [resetOpen, setResetOpen] = useState(false);

  const { data: ledger, refresh: refreshLedger } = usePolling(
    () => fetchJson(`/api/reports/ledger${viewDate ? `?date=${viewDate}` : ""}`),
    8000,
    [viewDate]
  );
  const { data: productReport, refresh: refreshProductReport } = usePolling(
    () => fetchJson(`/api/reports/products${viewDate ? `?date=${viewDate}` : ""}`),
    15000,
    [viewDate]
  );

  async function loadDays() {
    const d = await fetchJson("/api/reports/days?limit=90");
    setDays(d.days);
    setDaysLoaded(true);
  }
  useEffect(() => {
    loadDays();
  }, []);

  const monthly = useMemo(() => {
    const map = new Map();
    for (const d of days) {
      const key = d.date.slice(0, 7);
      const label = new Date(`${d.date}T12:00:00`).toLocaleDateString("tr-TR", { year: "numeric", month: "long" });
      const cur = map.get(key) || { key, label, total: 0, count: 0, sittingSum: 0, sittingCount: 0 };
      cur.total += d.totalRevenue;
      cur.count += 1;
      if (d.avgSittingMinutes !== null) {
        cur.sittingSum += d.avgSittingMinutes * d.tableSessionCount;
        cur.sittingCount += d.tableSessionCount;
      }
      map.set(key, cur);
    }
    return Array.from(map.values())
      .map((m) => ({ ...m, avgSittingMinutes: m.sittingCount > 0 ? Math.round(m.sittingSum / m.sittingCount) : null }))
      .sort((a, b) => (a.key < b.key ? 1 : -1));
  }, [days]);

  const dailyChartData = useMemo(
    () =>
      [...days].slice(0, 14).reverse().map((d) => ({
        label: new Date(`${d.date}T12:00:00`).toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit" }),
        total: d.totalRevenue,
      })),
    [days]
  );

  const yesterday = today ? days.find((d) => d.date === yesterdayStr(today.date)) : null;
  const entries = ledger?.entries || [];
  const viewTotal = ledger?.totalRevenue ?? 0;

  const paymentMethodData = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      const key = e.methodLabel || e.method;
      map.set(key, (map.get(key) || 0) + e.amount);
    }
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [entries]);

  const refreshAll = () => {
    refreshToday();
    refreshLedger();
    refreshProductReport();
    loadDays();
  };

  return (
    <div className="flex flex-col gap-6 max-w-6xl">
      <PageHeader eyebrow="Yönetim" title="Raporlar" subtitle="Satış, ürün ve zaman analizleri — canlı güncellenir." />

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`tap-target relative shrink-0 rounded-2xl px-5 text-sm font-bold border-2 border-edge transition-colors ${
                active ? "text-paper" : "bg-ink-card hover:bg-gold-light/50"
              }`}
            >
              {active && (
                <motion.div
                  layoutId="raporlar-tab"
                  className="absolute inset-0 rounded-[14px] bg-deep -z-10"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              {t.label}
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22 }}
          className="flex flex-col gap-6"
        >
          {tab === "genel" && (
            <>
              <SmartSummary insights={insights} today={today} />
              <div className="card p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-xl">Bugün</h2>
                  <span className="text-white/40 text-xs font-semibold">{today ? displayDate(today.date) : ""}</span>
                </div>
                {today ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <MiniStat label="Toplam Ciro" numericValue={today.totalRevenue} format={formatCurrency} highlight icon={Wallet} iconColor="bg-gold-light text-deep" delta={percentDelta(today.totalRevenue, yesterday?.totalRevenue)} />
                    <MiniStat label="Kapanan Adisyon" numericValue={today.ticketCount} icon={Receipt} iconColor="bg-burgundy text-paper" delta={percentDelta(today.ticketCount, yesterday?.orderCount)} />
                    <MiniStat label="Ödeme Sayısı" numericValue={today.paymentCount} icon={CreditCard} iconColor="bg-deep text-paper" delta={percentDelta(today.paymentCount, yesterday?.paymentCount)} />
                    <MiniStat label="Ort. Oturma" numericValue={today.avgSittingMinutes ?? 0} format={(v) => (today.avgSittingMinutes !== null ? `${Math.round(v)} dk` : "—")} icon={Clock} iconColor="bg-emerald-600 text-paper" delta={percentDelta(today.avgSittingMinutes, yesterday?.avgSittingMinutes)} />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <SkeletonBlock key={i} className="h-24" />
                    ))}
                  </div>
                )}
              </div>
              <div className="grid lg:grid-cols-5 gap-6">
                <div className="card p-6 lg:col-span-3">
                  <h2 className="font-display text-xl mb-1">Ciro Trendi</h2>
                  <p className="text-white/35 text-xs mb-2">Son 14 gün</p>
                  <RevenueTrendChart data={dailyChartData} />
                </div>
                <div className="card p-6 lg:col-span-2">
                  <h2 className="font-display text-xl mb-1">Ödeme Yöntemi</h2>
                  <p className="text-white/35 text-xs mb-2">{viewDate ? displayDate(viewDate) : "Bugün"}</p>
                  <PaymentMethodDonut data={paymentMethodData} />
                </div>
              </div>
            </>
          )}

          {tab === "satis" && (
            <div className="card p-6">
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <h2 className="font-display text-xl">{viewDate ? `${displayDate(viewDate)} — İşlemler` : "Bugünün İşlemleri"}</h2>
                <div className="flex items-center gap-3">
                  <span className="font-display text-2xl text-burgundy">
                    <AnimatedNumber value={viewTotal} format={formatCurrency} />
                  </span>
                  {viewDate && (
                    <Button variant="ghost" className="text-xs !py-2" onClick={() => setViewDate(null)}>
                      Bugüne Dön
                    </Button>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {entries.map((e) => (
                  <LedgerRow key={e.paymentId} entry={e} expanded={expanded === e.paymentId} onToggle={() => setExpanded(expanded === e.paymentId ? null : e.paymentId)} onDeleteRequest={() => setDeleteTarget(e)} />
                ))}
                {ledger && entries.length === 0 && (
                  <p className="text-white/30 text-center py-8 text-sm">{viewDate ? "Bu günde ödeme kaydı yok." : "Bugün henüz ödeme alınmadı."}</p>
                )}
              </div>
            </div>
          )}

          {tab === "urun" && (
            <>
              <TopProducts insights={insights} />
              <div className="card p-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-display text-xl">{viewDate ? `${displayDate(viewDate)} — Ürün Satışları` : "Bugünün Ürün Satışları"}</h2>
                  {productReport && (
                    <span className="text-white/50 text-xs font-bold">
                      <AnimatedNumber value={productReport.totalQuantity} format={(v) => Math.round(v)} /> adet · <AnimatedNumber value={productReport.totalRevenue} format={formatCurrency} />
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-1.5">
                  {(productReport?.rows || []).map((row) => (
                    <div key={`${row.productId}::${row.variant || ""}`} className="flex items-center justify-between rounded-xl2 bg-ink-soft border border-edge/20 px-4 py-2">
                      <div className="min-w-0">
                        <div className="text-white text-sm font-bold truncate">{row.name}</div>
                        {row.variant && <div className="text-white/40 text-xs">{row.variant}</div>}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-white/50 text-xs font-semibold">{row.quantity} adet</span>
                        <span className="font-display text-burgundy">{formatCurrency(row.revenue)}</span>
                      </div>
                    </div>
                  ))}
                  {productReport && productReport.rows.length === 0 && (
                    <p className="text-white/30 text-center py-8 text-sm">{viewDate ? "Bu günde satış kaydı yok." : "Bugün henüz satış yok."}</p>
                  )}
                </div>
              </div>
            </>
          )}

          {tab === "zaman" && (
            <>
              <HeatMap insights={insights} />
              <HourlyReport />
            </>
          )}

          {tab === "gecmis" && (
            <>
              {monthly.length > 0 && (
                <div className="card p-6">
                  <h2 className="font-display text-xl mb-4">Aylık Karşılaştırma</h2>
                  <div className="flex flex-col gap-2">
                    {monthly.map((m) => (
                      <div key={m.key} className="flex items-center justify-between rounded-xl2 bg-ink-soft border border-edge/20 px-4 py-2.5 gap-3">
                        <span className="text-white text-sm font-bold capitalize">{m.label}</span>
                        <span className="text-white/40 text-xs">{m.count} gün</span>
                        <span className="text-white/40 text-xs">{m.avgSittingMinutes !== null ? `${m.avgSittingMinutes} dk ort.` : "—"}</span>
                        <span className="font-display text-burgundy">{formatCurrency(m.total)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="card p-6">
                <h2 className="font-display text-xl mb-1">Geçmiş Günler</h2>
                <p className="text-white/35 text-xs mb-4">Bir güne tıkla — Satışlar ve Ürünler sekmeleri o günü gösterir.</p>
                <div className="flex flex-col gap-2">
                  {days.map((d) => (
                    <button
                      key={d.date}
                      onClick={() => {
                        setViewDate(d.date);
                        setTab("satis");
                      }}
                      className={`tap-target w-full flex items-center justify-between rounded-xl2 border-2 px-4 text-left transition-colors hover:bg-gold-light/40 ${viewDate === d.date ? "bg-gold-light/60 border-edge" : "bg-ink-soft border-edge/20"}`}
                    >
                      <div>
                        <div className="text-white text-sm font-bold">{displayDate(d.date)}</div>
                        <div className="text-white/40 text-xs">
                          {d.orderCount} adisyon{d.avgSittingMinutes !== null && ` · ${d.avgSittingMinutes} dk ort. oturma`}
                        </div>
                      </div>
                      <span className="font-display text-burgundy">{formatCurrency(d.totalRevenue)}</span>
                    </button>
                  ))}
                  {daysLoaded && days.length === 0 && <p className="text-white/30 text-center py-8 text-sm">Henüz geçmiş gün kaydı yok.</p>}
                </div>
              </div>
              <div className="card p-6 !border-red-700">
                <h2 className="text-red-300 font-display text-xl mb-2">Tehlikeli Bölge</h2>
                <p className="text-white/55 text-sm mb-4">
                  Bu işlem tüm ödeme kayıtlarını, vardiya/gün geçmişini ve nakit hareketlerini kalıcı olarak siler. Masalar, adisyonlar ve menü etkilenmez. Geri alınamaz.
                </p>
                <Button className="!bg-red-700" onClick={() => setResetOpen(true)}>
                  Tüm Raporları Sıfırla
                </Button>
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>

      <DeletePaymentModal
        entry={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => {
          setDeleteTarget(null);
          refreshAll();
        }}
      />
      <ResetReportsModal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onReset={() => {
          setResetOpen(false);
          setViewDate(null);
          refreshAll();
        }}
      />
    </div>
  );
}

// Kural tabanlı "Günün özeti": veriden otomatik çıkarılan cümleler + gün sonu tahmini.
function SmartSummary({ insights, today }) {
  if (!insights) return <SkeletonBlock className="h-44" />;
  const dayNames = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  const bestDay = insights.weekdayAvg.indexOf(Math.max(...insights.weekdayAvg));
  const peakHour = insights.hourTotals.indexOf(Math.max(...insights.hourTotals));
  const growth = percentDelta(insights.total, insights.prevTotal);
  const facts = [];
  if (insights.total > 0) {
    facts.push(`En yoğun saat ${String(peakHour).padStart(2, "0")}:00 – ${String((peakHour + 1) % 24).padStart(2, "0")}:00.`);
    facts.push(`${dayNames[bestDay]} günleri ortalama ${formatCurrency(insights.weekdayAvg[bestDay])} ile en güçlü gün.`);
    facts.push(`Ortalama adisyon ${formatCurrency(insights.avgTicket)}.`);
    if (growth !== null) facts.push(`Son ${insights.days} gün, öncekine göre ${growth >= 0 ? "%" + Math.round(growth) + " yukarıda" : "%" + Math.abs(Math.round(growth)) + " aşağıda"}.`);
  }
  const vs = insights.avgDay > 0 ? percentDelta(insights.today, insights.avgDay) : null;
  return (
    <div className="theme-dark relative overflow-hidden rounded-[28px] border-2 border-edge bg-ink-soft text-white p-6 sm:p-8 shadow-pop">
      <div className="pointer-events-none absolute -left-16 -bottom-24 w-72 h-72 rounded-full bg-burgundy/50 blur-3xl" />
      <div className="relative grid md:grid-cols-5 gap-6 items-center">
        <div className="md:col-span-2">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-gold-light mb-2 flex items-center gap-2">
            <Sparkles size={14} /> Gün sonu tahmini
          </div>
          {insights.projection ? (
            <>
              <div className="font-display text-5xl sm:text-6xl leading-none text-gold-light">
                <AnimatedNumber value={insights.projection} format={formatCurrency} />
              </div>
              <p className="text-white/55 text-sm font-semibold mt-3">
                Şu ana kadar {formatCurrency(insights.today)}. Bu gidişle gün böyle kapanır
                {vs !== null && ` (ortalama güne göre ${vs >= 0 ? "+" : ""}${Math.round(percentDelta(insights.projection, insights.avgDay))}%)`}.
              </p>
            </>
          ) : (
            <p className="text-white/55 text-sm font-semibold">
              Tahmin için birkaç günlük satış verisi ve bugün en az bir ödeme gerekli.
            </p>
          )}
        </div>
        <div className="md:col-span-3 flex flex-col gap-2">
          {facts.length === 0 && <p className="text-white/50 text-sm">Veri biriktikçe burada otomatik bulgular göreceksin.</p>}
          {facts.map((f, i) => (
            <motion.div key={f} initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.08 }} className="flex gap-3 items-start rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm font-semibold">
              <span className="mt-1 w-2 h-2 rounded-full bg-gold-light shrink-0" />
              {f}
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

function TopProducts({ insights }) {
  if (!insights) return <SkeletonBlock className="h-64" />;
  const max = Math.max(...insights.topProducts.map((p) => p.revenue), 1);
  return (
    <div className="card p-6">
      <h2 className="font-display text-xl mb-1">En Çok Kazandıranlar</h2>
      <p className="text-white/35 text-xs mb-4">Son {insights.days} gün · ciroya göre</p>
      <div className="flex flex-col gap-3">
        {insights.topProducts.map((p, i) => (
          <div key={p.name}>
            <div className="flex justify-between text-sm font-bold mb-1">
              <span className="truncate"><span className="text-white/35 mr-2">{i + 1}</span>{p.name}</span>
              <span className="shrink-0 ml-3">{formatCurrency(p.revenue)} <span className="text-white/40 font-semibold text-xs">· {p.quantity} adet</span></span>
            </div>
            <div className="h-3 rounded-full border-2 border-edge bg-ink-soft overflow-hidden">
              <motion.div initial={{ width: 0 }} animate={{ width: `${(p.revenue / max) * 100}%` }} transition={{ duration: 0.8, delay: i * 0.05, ease: [0.2, 0.8, 0.2, 1] }} className={`h-full ${i === 0 ? "bg-burgundy" : "bg-gold-light"}`} />
            </div>
          </div>
        ))}
        {insights.topProducts.length === 0 && <p className="text-white/30 text-center py-6 text-sm">Henüz veri yok.</p>}
      </div>
    </div>
  );
}

// Gün × saat ısı haritası: hangi gün/saat ne kadar ciro yapıyor.
function HeatMap({ insights }) {
  const [hover, setHover] = useState(null);
  if (!insights) return <SkeletonBlock className="h-72" />;
  const dayNames = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
  const max = Math.max(...insights.heat.flat(), 1);
  const hours = Array.from({ length: 24 }, (_, i) => i);
  return (
    <div className="card p-6">
      <div className="flex items-start justify-between gap-3 mb-4 flex-wrap">
        <div>
          <h2 className="font-display text-xl">Yoğunluk Haritası</h2>
          <p className="text-white/35 text-xs">Son {insights.days} gün · koyu = daha çok ciro</p>
        </div>
        <div className="rounded-xl border-2 border-edge bg-gold-light text-deep px-3 py-1.5 text-sm font-bold min-h-[2.25rem]">
          {hover ? `${dayNames[hover.d]} ${String(hover.h).padStart(2, "0")}:00 — ${formatCurrency(insights.heat[hover.d][hover.h])}` : "Bir kutunun üstüne gel"}
        </div>
      </div>
      <div className="overflow-x-auto">
        <div className="min-w-[640px]">
          <div className="grid gap-1" style={{ gridTemplateColumns: "34px repeat(24, minmax(0, 1fr))" }}>
            <span />
            {hours.map((h) => (
              <span key={h} className="text-[9px] text-center text-white/40 font-bold">{h}</span>
            ))}
            {insights.heat.map((row, d) => (
              <Fragment key={d}>
                <span className="text-[11px] font-extrabold text-white/60 self-center">{dayNames[d]}</span>
                {row.map((v, h) => {
                  const a = v / max;
                  return (
                    <motion.div
                      key={h}
                      initial={{ opacity: 0, scale: 0.6 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: (d * 24 + h) * 0.003 }}
                      onMouseEnter={() => setHover({ d, h })}
                      className="aspect-square rounded-[5px] border border-edge/15 cursor-crosshair"
                      style={{ background: v > 0 ? `rgb(214 58 31 / ${0.12 + a * 0.88})` : "rgb(var(--c-ink-soft))" }}
                    />
                  );
                })}
              </Fragment>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function HourlyReport() {
  const todayIso = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
  const [from, setFrom] = useState("2026-08-18");
  const [to, setTo] = useState(todayIso);
  const [startHour, setStartHour] = useState(11);
  const [endHour, setEndHour] = useState(15);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const d = await fetchJson(
        `/api/reports/hourly?from=${from}&to=${to}&startHour=${startHour}&endHour=${endHour}`
      );
      setData(d);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hours = Array.from({ length: 25 }, (_, i) => i);
  const fieldCls = "input-field !py-1.5 !text-sm";

  return (
    <div className="card p-6">
      <h2 className="text-white font-bold text-lg mb-1">Saat Aralığı Satış Raporu</h2>
      <p className="text-white/35 text-xs mb-4">
        Seçilen tarih aralığında, her gün sadece belirlediğin saatler arasında ödemesi alınan
        tabak sayısı (içecekler ayrı gösterilir).
      </p>
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="text-white/40 text-xs">
          Başlangıç
          <input type="date" className={fieldCls} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-white/40 text-xs">
          Bitiş
          <input type="date" className={fieldCls} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="text-white/40 text-xs">
          Saatten
          <select className={fieldCls} value={startHour} onChange={(e) => setStartHour(Number(e.target.value))}>
            {hours.slice(0, 24).map((h) => (
              <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
            ))}
          </select>
        </label>
        <label className="text-white/40 text-xs">
          Saate kadar
          <select className={fieldCls} value={endHour} onChange={(e) => setEndHour(Number(e.target.value))}>
            {hours.slice(1).map((h) => (
              <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
            ))}
          </select>
        </label>
        <Button variant="gold" className="!py-2 text-sm" disabled={loading} onClick={load}>
          {loading ? "Hesaplanıyor…" : "Göster"}
        </Button>
      </div>

      {error && <div className="text-red-300 text-sm mb-2">{error}</div>}

      {data && (
        <>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <MiniStat label="Toplam Tabak" value={data.totalPlates} highlight />
            <MiniStat label="Adisyon" value={data.totalTickets} />
            <MiniStat label="İçecek" value={data.totalDrinks} />
          </div>

          <div className="flex flex-col gap-1.5 max-h-96 overflow-y-auto mb-4">
            {[...data.days].reverse().map((d) => (
              <div
                key={d.date}
                className="flex items-center justify-between rounded-xl2 bg-ink-soft border border-ink-border px-4 py-2"
              >
                <span className="text-white text-sm">{displayDate(d.date)}</span>
                <span className="flex items-center gap-4">
                  <span className="text-white/40 text-xs">{d.ticketCount} adisyon</span>
                  <span className={`font-bold text-sm ${d.plates ? "text-gold" : "text-white/25"}`}>
                    {d.plates} tabak
                  </span>
                </span>
              </div>
            ))}
          </div>

          {data.products.length > 0 && (
            <>
              <div className="text-white/50 text-xs font-semibold uppercase tracking-wide mb-2">
                Ürün dağılımı (toplam)
              </div>
              <div className="flex flex-col gap-1">
                {data.products.map((p) => (
                  <div key={p.name} className="flex justify-between text-sm text-white/70 px-1">
                    <span className="truncate">{p.name}</span>
                    <span className="text-gold font-semibold shrink-0 ml-3">{p.quantity}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function MiniStat({ label, value, numericValue, format, highlight, icon: Icon, iconColor, delta }) {
  const hasDelta = typeof delta === "number" && Number.isFinite(delta);
  const positive = hasDelta && delta >= 0;

  return (
    <div className="relative rounded-xl2 bg-ink-soft border border-ink-border px-4 py-3">
      <div className="flex items-center justify-between mb-2">
        {Icon ? (
          <span className={`flex items-center justify-center w-7 h-7 rounded-lg shrink-0 ${iconColor || "bg-white/10 text-white/60"}`}>
            <Icon size={14} strokeWidth={2.25} />
          </span>
        ) : (
          <span />
        )}
        {hasDelta && (
          <span
            className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
              positive ? "bg-emerald-500/15 text-emerald-400" : "bg-red-500/15 text-red-400"
            }`}
          >
            {positive ? "+" : ""}
            {Math.round(delta)}%
          </span>
        )}
      </div>
      <div className={`font-black text-lg ${highlight ? "text-gold" : "text-white"}`}>
        {numericValue !== undefined ? <AnimatedNumber value={numericValue} format={format} /> : value}
      </div>
      <div className="text-white/35 text-[10px] uppercase tracking-wide mt-0.5">{label}</div>
    </div>
  );
}

function LedgerRow({ entry, expanded, onToggle, onDeleteRequest }) {
  const time = new Date(entry.paidAt).toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div className="rounded-xl2 bg-ink-soft border border-ink-border overflow-hidden">
      <button onClick={onToggle} className="tap-target w-full flex items-center justify-between px-4 gap-3">
        <div className="text-left flex items-center gap-3 min-w-0">
          <span className="text-white/40 text-xs font-mono shrink-0">{time}</span>
          <span className="text-white font-semibold text-sm truncate">{entry.label}</span>
          <span className="text-white/30 text-xs shrink-0">{entry.methodLabel}</span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-gold font-bold">{formatCurrency(entry.amount)}</span>
          <span className="text-white/30 text-xs">{expanded ? "▲" : "▼"}</span>
        </div>
      </button>
      {expanded && (
        <div className="px-4 pb-4 pt-1 border-t border-ink-border flex flex-col gap-2">
          {entry.items.length > 0 ? (
            <div className="flex flex-col gap-1">
              {entry.items.map((it, i) => (
                <div key={i} className="flex justify-between text-white/60 text-sm">
                  <span>
                    {it.quantity}× {it.name}
                  </span>
                  <span>{formatCurrency(it.unitPrice * it.quantity)}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-white/30 text-xs">Ürün bilgisi bulunamadı.</p>
          )}
          <Button
            variant="ghost"
            className="text-xs !text-red-300 !border-red-900/40 mt-2 self-start"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteRequest();
            }}
          >
            Ödemeyi Sil
          </Button>
        </div>
      )}
    </div>
  );
}

function DeletePaymentModal({ entry, onClose, onDeleted }) {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setPassword("");
    setError("");
  }, [entry]);

  async function submit() {
    setLoading(true);
    setError("");
    try {
      await fetchJson(`/api/reports/ledger/${entry.paymentId}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmPassword: password }),
      });
      onDeleted();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={!!entry} onClose={onClose} title="Ödemeyi Sil" size="sm">
      <div className="flex flex-col gap-3">
        <p className="text-white/60 text-sm">
          Bu işlem geri alınamaz ve o günün cirosundan düşer. Devam etmek için silme şifresini
          girin.
        </p>
        {error && <div className="text-red-300 text-sm">{error}</div>}
        <input
          type="password"
          className="input-field"
          placeholder="Silme şifresi"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button
          className="!bg-red-700 hover:!bg-red-600"
          disabled={loading || !password}
          onClick={submit}
        >
          {loading ? "Siliniyor…" : "Kalıcı Olarak Sil"}
        </Button>
      </div>
    </Modal>
  );
}

function ResetReportsModal({ open, onClose, onReset }) {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setPassword("");
      setError("");
    }
  }, [open]);

  async function submit() {
    setLoading(true);
    setError("");
    try {
      await fetchJson("/api/reports/reset", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmPassword: password }),
      });
      onReset();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Tüm Raporları Sıfırla" size="sm">
      <div className="flex flex-col gap-3">
        <p className="text-red-300 text-sm font-semibold">
          Bu, tüm ödeme, gün ve vardiya geçmişini kalıcı olarak siler. Sanki hiç satış
          yapılmamış gibi sıfırlanır. Bu işlem geri alınamaz.
        </p>
        {error && <div className="text-red-300 text-sm">{error}</div>}
        <input
          type="password"
          className="input-field"
          placeholder="Silme şifresi"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button
          className="!bg-red-700 hover:!bg-red-600"
          disabled={loading || !password}
          onClick={submit}
        >
          {loading ? "Sıfırlanıyor…" : "Her Şeyi Sıfırla"}
        </Button>
      </div>
    </Modal>
  );
}

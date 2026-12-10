"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDownLeft, ArrowUpRight, Clock, Lock, Play, Printer, TriangleAlert, Wallet } from "lucide-react";
import { usePolling } from "@/hooks/usePolling";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import PageHeader from "@/components/ui/PageHeader";
import AnimatedNumber from "@/components/ui/AnimatedNumber";
import { SkeletonBlock } from "@/components/ui/Skeleton";
import { formatCurrency } from "@/lib/format";

async function fetchJson(url, opts) {
  const res = await fetch(url, opts);
  const data = await res.json();
  if (!data.ok) throw new Error(data.error);
  return data.data;
}

const METHOD_COLORS = ["#F2B632", "#D63A1F", "#FFFCF5", "#2F7D52", "#3B6FD4"];

function useElapsed(since) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!since) return "00:00:00";
  const s = Math.max(Math.floor((now - new Date(since).getTime()) / 1000), 0);
  const p = (n) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

const clock = (d) => new Date(d).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });

export default function KasaPage() {
  const { data: live, refresh } = usePolling(() => fetchJson("/api/shifts/live"), 5000, []);
  const shift = live?.shift;

  const [openingCash, setOpeningCash] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [movementModal, setMovementModal] = useState(null);
  const [closeModal, setCloseModal] = useState(false);
  const [lastReport, setLastReport] = useState(null);
  const elapsed = useElapsed(shift?.openedAt);

  async function handleStartShift() {
    setStarting(true);
    setStartError("");
    try {
      await fetchJson("/api/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ openingCash: Number(openingCash) || 0 }),
      });
      setLastReport(null);
      setOpeningCash("");
      refresh();
    } catch (err) {
      setStartError(err.message);
    } finally {
      setStarting(false);
    }
  }

  if (!live) {
    return (
      <div className="flex flex-col gap-5 max-w-6xl">
        <PageHeader eyebrow="Genel" title="Kasa" />
        <SkeletonBlock className="h-64" />
        <div className="grid md:grid-cols-2 gap-5">
          <SkeletonBlock className="h-48" />
          <SkeletonBlock className="h-48" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-6xl">
      <PageHeader
        eyebrow="Genel"
        title="Kasa"
        subtitle={shift ? `Vardiya ${clock(shift.openedAt)} itibarıyla açık` : "Şu an açık vardiya yok"}
      />

      {!shift && !lastReport && (
        <div className="relative overflow-hidden rounded-[28px] border-2 border-edge bg-gold-light text-deep p-8 sm:p-12 shadow-pop">
          <div className="pointer-events-none absolute -right-16 -bottom-16 w-72 h-72 rounded-full border-[18px] border-deep/90" />
          <div className="pointer-events-none absolute right-40 -top-10 w-40 h-40 rounded-full bg-burgundy" />
          <div className="relative max-w-lg">
            <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.25em] mb-4">
              <Lock size={14} /> Kasa kapalı
            </div>
            <h2 className="font-display text-5xl sm:text-6xl leading-[0.92] mb-3">Güne taze başla.</h2>
            <p className="font-semibold opacity-70 mb-6">
              Çekmecedeki açılış nakdini gir, vardiyayı başlat. Satışlar o andan itibaren bu vardiyaya yazılır.
            </p>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.18em] mb-2 opacity-60">Açılış nakdi</div>
            <div className="flex flex-wrap gap-2 mb-3">
              {[0, 500, 1000, 2000, 3000].map((v) => (
                <button
                  key={v}
                  onClick={() => setOpeningCash(String(v))}
                  className={`rounded-xl border-2 border-edge px-4 py-2 font-bold text-sm transition-all active:translate-y-0.5 ${
                    Number(openingCash) === v && openingCash !== "" ? "bg-deep text-paper" : "bg-paper text-deep hover:-translate-y-0.5"
                  }`}
                >
                  {v === 0 ? "Boş" : formatCurrency(v)}
                </button>
              ))}
            </div>
            <input
              type="number"
              inputMode="decimal"
              className="input-field !bg-paper !text-deep mb-4 text-lg font-bold"
              placeholder="Başka bir tutar yaz…"
              value={openingCash}
              onChange={(e) => setOpeningCash(e.target.value)}
            />
            {startError && <div className="text-burgundy font-bold text-sm mb-2">{startError}</div>}
            <Button className="!bg-deep !text-paper w-full sm:w-auto" disabled={starting} onClick={handleStartShift}>
              <Play size={18} /> {starting ? "Başlatılıyor…" : "Vardiyayı Başlat"}
            </Button>
          </div>
        </div>
      )}

      {shift && <LiveShift live={live} elapsed={elapsed} onMovement={setMovementModal} onClose={() => setCloseModal(true)} />}

      {lastReport && <ZReportCard report={lastReport} onDismiss={() => setLastReport(null)} />}

      <CashMovementModal type={movementModal} shiftId={shift?._id} onClose={() => setMovementModal(null)} onDone={refresh} />
      <CloseShiftModal
        open={closeModal}
        shiftId={shift?._id}
        expectedCash={live?.expectedCash || 0}
        openTicketCount={live?.openTicketCount || 0}
        onClose={() => setCloseModal(false)}
        onClosed={(report) => {
          setLastReport(report);
          refresh();
        }}
      />
    </div>
  );
}

function LiveShift({ live, elapsed, onMovement, onClose }) {
  const total = live.byMethod.reduce((s, m) => s + m.amount, 0);
  return (
    <>
      <div className="grid lg:grid-cols-3 gap-5">
        {/* Sahne: koyu ciro bloğu */}
        <div className="theme-dark lg:col-span-2 relative overflow-hidden rounded-[28px] border-2 border-edge bg-ink-soft text-white p-6 sm:p-8 shadow-pop">
          <div className="pointer-events-none absolute -right-20 -top-20 w-72 h-72 rounded-full bg-burgundy/60 blur-3xl" />
          <div className="relative flex items-center justify-between mb-6">
            <div className="flex items-center gap-2 rounded-full border-2 border-white/20 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.16em]">
              <span className="relative flex w-2.5 h-2.5">
                <span className="absolute inset-0 rounded-full bg-emerald-400 animate-ping" />
                <span className="relative w-2.5 h-2.5 rounded-full bg-emerald-400" />
              </span>
              Vardiya açık
            </div>
            <div className="flex items-center gap-2 font-mono text-lg font-bold tabular-nums text-white/80">
              <Clock size={16} /> {elapsed}
            </div>
          </div>
          <div className="relative">
            <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-white/45 mb-1">Vardiya cirosu</div>
            <div className="font-display text-6xl sm:text-8xl leading-none text-gold-light">
              <AnimatedNumber value={live.revenue} format={formatCurrency} />
            </div>
            <div className="text-white/50 text-sm font-semibold mt-2">{live.paymentCount} ödeme alındı</div>
          </div>

          {/* ödeme yöntemi şeridi */}
          <div className="relative mt-7">
            <div className="flex h-5 rounded-full overflow-hidden border-2 border-white/25 bg-white/5">
              {total > 0 ? (
                live.byMethod.map((m, i) => (
                  <motion.div
                    key={m.method}
                    initial={{ width: 0 }}
                    animate={{ width: `${(m.amount / total) * 100}%` }}
                    transition={{ duration: 0.9, ease: [0.2, 0.8, 0.2, 1] }}
                    style={{ background: METHOD_COLORS[i % METHOD_COLORS.length] }}
                  />
                ))
              ) : (
                <div className="w-full" />
              )}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 mt-3">
              {live.byMethod.map((m, i) => (
                <div key={m.method} className="flex items-center gap-2 text-sm">
                  <span className="w-3 h-3 rounded-full border border-white/30" style={{ background: METHOD_COLORS[i % METHOD_COLORS.length] }} />
                  <span className="text-white/60 font-semibold">{m.label}</span>
                  <span className="font-bold">{formatCurrency(m.amount)}</span>
                </div>
              ))}
              {live.byMethod.length === 0 && <span className="text-white/40 text-sm">Henüz ödeme yok</span>}
            </div>
          </div>
        </div>

        {/* Çekmece */}
        <div className="card p-6 flex flex-col">
          <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-white/50 mb-3">
            <Wallet size={15} /> Çekmecede olması gereken
          </div>
          <div className="font-display text-5xl leading-none text-burgundy mb-5">
            <AnimatedNumber value={live.expectedCash} format={formatCurrency} />
          </div>
          <div className="flex flex-col gap-2 text-sm flex-1">
            <FormulaRow label="Açılış nakdi" value={live.shift.openingCash} />
            <FormulaRow label="Nakit satışlar" value={live.byMethod.find((m) => m.method === "nakit")?.amount || 0} sign="+" />
            <FormulaRow label="Nakit giriş" value={live.cashIn} sign="+" />
            <FormulaRow label="Nakit çıkış" value={live.cashOut} sign="−" />
          </div>
          <div className="grid grid-cols-2 gap-3 mt-5">
            <Button variant="ghost" className="!px-3 text-sm" onClick={() => onMovement("giris")}>
              <ArrowDownLeft size={16} /> Giriş
            </Button>
            <Button variant="ghost" className="!px-3 text-sm" onClick={() => onMovement("cikis")}>
              <ArrowUpRight size={16} /> Çıkış
            </Button>
          </div>
        </div>
      </div>

      {live.openTicketCount > 0 && (
        <div className="rounded-2xl border-2 border-edge bg-gold-light text-deep p-4 flex flex-wrap items-center gap-x-4 gap-y-2 shadow-glow">
          <TriangleAlert size={22} />
          <div className="font-bold">
            {live.openTicketCount} adisyon hâlâ açık · {formatCurrency(live.openAmount)} tahsil edilmemiş
          </div>
          <div className="flex flex-wrap gap-1.5 sm:ml-auto">
            {live.openTables.map((t) => (
              <span key={t} className="rounded-full border-2 border-edge bg-paper px-2.5 py-0.5 text-xs font-extrabold">
                {t}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-5">
        <div className="card p-5">
          <h3 className="font-display text-xl mb-4">Son ödemeler</h3>
          <Feed items={live.recentPayments} empty="Henüz ödeme alınmadı.">
            {(p) => (
              <>
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate">{p.label}</div>
                  <div className="text-white/40 text-xs">{p.method} · {clock(p.at)}</div>
                </div>
                <div className="font-display text-lg text-burgundy">{formatCurrency(p.amount)}</div>
              </>
            )}
          </Feed>
        </div>
        <div className="card p-5">
          <h3 className="font-display text-xl mb-4">Nakit hareketleri</h3>
          <Feed items={live.movements} empty="Bu vardiyada nakit hareketi yok.">
            {(m) => (
              <>
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`w-8 h-8 rounded-full border-2 border-edge flex items-center justify-center shrink-0 ${m.type === "giris" ? "bg-gold-light text-deep" : "bg-burgundy text-paper"}`}>
                    {m.type === "giris" ? <ArrowDownLeft size={15} /> : <ArrowUpRight size={15} />}
                  </span>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{m.reason}</div>
                    <div className="text-white/40 text-xs">{clock(m.at)}</div>
                  </div>
                </div>
                <div className="font-display text-lg">{m.type === "giris" ? "+" : "−"}{formatCurrency(m.amount)}</div>
              </>
            )}
          </Feed>
        </div>
      </div>

      <div className="flex justify-end">
        <Button className="!bg-burgundy" onClick={onClose}>
          <Lock size={17} /> Vardiyayı Kapat · Z-Raporu
        </Button>
      </div>
    </>
  );
}

function FormulaRow({ label, value, sign }) {
  return (
    <div className="flex items-center justify-between border-b border-dashed border-edge/25 pb-1.5">
      <span className="text-white/55 font-semibold">{label}</span>
      <span className="font-bold tabular-nums">
        {sign ? `${sign} ` : ""}
        {formatCurrency(value)}
      </span>
    </div>
  );
}

function Feed({ items, empty, children }) {
  if (!items.length) return <p className="text-white/35 text-sm py-6 text-center">{empty}</p>;
  return (
    <div className="flex flex-col">
      {items.map((it, i) => (
        <motion.div
          key={it._id}
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: i * 0.04, duration: 0.3 }}
          className="flex items-center justify-between gap-3 py-2.5 border-b border-dashed border-edge/20 last:border-0"
        >
          {children(it)}
        </motion.div>
      ))}
    </div>
  );
}

function CashMovementModal({ type, shiftId, onClose, onDone }) {
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const reasons = type === "giris" ? ["Bozuk para", "Kasaya ekleme"] : ["Market alışverişi", "Kurye / bahşiş", "Avans", "Malzeme"];

  async function submit() {
    if (!amount || !reason) return;
    setLoading(true);
    setError("");
    try {
      await fetchJson(`/api/shifts/${shiftId}/cash-movement`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, amount: Number(amount), reason }),
      });
      onDone();
      setAmount("");
      setReason("");
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={!!type} onClose={onClose} title={type === "giris" ? "Nakit Giriş" : "Nakit Çıkış"} size="sm">
      <div className="flex flex-col gap-3">
        {error && <div className="text-red-300 text-sm font-bold">{error}</div>}
        <input type="number" inputMode="decimal" className="input-field text-xl font-bold" placeholder="Tutar" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {reasons.map((r) => (
            <button key={r} onClick={() => setReason(r)} className={`rounded-full border-2 border-edge px-3 py-1 text-xs font-bold transition-colors ${reason === r ? "bg-gold-light text-deep" : "hover:bg-ink-soft"}`}>
              {r}
            </button>
          ))}
        </div>
        <input className="input-field" placeholder="Gerekçe" value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button variant="gold" disabled={loading || !amount || !reason} onClick={submit}>
          {loading ? "Kaydediliyor…" : "Kaydet"}
        </Button>
      </div>
    </Modal>
  );
}

const DENOMS = [200, 100, 50, 20, 10, 5, 1, 0.5];

function CloseShiftModal({ open, shiftId, expectedCash, openTicketCount, onClose, onClosed }) {
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setCounts({});
      setError("");
    }
  }, [open]);

  const counted = useMemo(() => DENOMS.reduce((s, d) => s + d * (counts[d] || 0), 0), [counts]);
  const diff = Math.round((counted - expectedCash) * 100) / 100;
  const touched = Object.values(counts).some((v) => v > 0);

  function bump(d, delta) {
    setCounts((c) => ({ ...c, [d]: Math.max((c[d] || 0) + delta, 0) }));
  }

  async function submit() {
    setLoading(true);
    setError("");
    try {
      const { shift } = await fetchJson(`/api/shifts/${shiftId}/close`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ closingCashCounted: touched ? counted : undefined }),
      });
      onClosed(shift.zReportSnapshot);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const status = !touched ? null : Math.abs(diff) < 0.01 ? "ok" : diff > 0 ? "fazla" : "eksik";

  return (
    <Modal open={open} onClose={onClose} title="Vardiyayı Kapat" size="lg">
      <div className="flex flex-col gap-4">
        {openTicketCount > 0 && (
          <div className="rounded-xl2 border-2 border-edge bg-gold-light text-deep px-4 py-2.5 text-sm font-bold flex items-center gap-2">
            <TriangleAlert size={18} /> {openTicketCount} adisyon hâlâ açık — kapatmadan önce kontrol et.
          </div>
        )}
        {error && <div className="text-red-300 text-sm font-bold">{error}</div>}
        <div>
          <div className="section-label mb-2">Çekmecedeki parayı say</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {DENOMS.map((d) => (
              <div key={d} className="rounded-2xl border-2 border-edge bg-ink-soft p-2.5 text-center">
                <div className="font-display text-xl leading-none mb-2">{d < 1 ? "50 kr" : `${d} ₺`}</div>
                <div className="flex items-center justify-between gap-1">
                  <button onClick={() => bump(d, -1)} className="w-8 h-8 rounded-lg border-2 border-edge bg-ink-card font-bold active:translate-y-0.5">−</button>
                  <span className="font-bold tabular-nums w-7">{counts[d] || 0}</span>
                  <button onClick={() => bump(d, 1)} className="w-8 h-8 rounded-lg border-2 border-edge bg-gold-light text-deep font-bold active:translate-y-0.5">+</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center">
          <Tally label="Beklenen" value={expectedCash} />
          <Tally label="Sayılan" value={counted} strong />
          <div className={`rounded-2xl border-2 border-edge p-3 ${status === "ok" ? "bg-emerald-500/20" : status ? "bg-burgundy text-paper" : "bg-ink-soft"}`}>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.15em] opacity-60">Fark</div>
            <div className="font-display text-2xl leading-tight">
              {status ? `${diff > 0 ? "+" : ""}${formatCurrency(diff)}` : "—"}
            </div>
            <div className="text-[11px] font-bold">
              {status === "ok" && "Kasa tam ✓"}
              {status === "fazla" && "Kasa fazla"}
              {status === "eksik" && "Kasa eksik"}
            </div>
          </div>
        </div>
        {!touched && <p className="text-white/40 text-xs -mt-1">Saymadan kapatırsan sistem beklenen tutarı baz alır (fark 0).</p>}

        <Button className="!bg-burgundy" disabled={loading} onClick={submit}>
          {loading ? "Kapatılıyor…" : "Vardiyayı Kapat ve Z-Raporu Oluştur"}
        </Button>
      </div>
    </Modal>
  );
}

function Tally({ label, value, strong }) {
  return (
    <div className={`rounded-2xl border-2 border-edge p-3 ${strong ? "bg-gold-light text-deep" : "bg-ink-soft"}`}>
      <div className="text-[10px] font-extrabold uppercase tracking-[0.15em] opacity-60">{label}</div>
      <div className="font-display text-2xl leading-tight">{formatCurrency(value)}</div>
    </div>
  );
}

function ZReportCard({ report, onDismiss }) {
  const line = (label, value, bold) => (
    <div className={`flex justify-between ${bold ? "font-bold text-base" : "text-sm"}`}>
      <span>{label}</span>
      <span className="tabular-nums">{formatCurrency(value)}</span>
    </div>
  );
  return (
    <motion.div initial={{ opacity: 0, y: 30, rotate: -1 }} animate={{ opacity: 1, y: 0, rotate: 0 }} transition={{ type: "spring", stiffness: 200, damping: 20 }} className="mx-auto w-full max-w-md">
      <div className="bg-paper text-deep border-2 border-edge shadow-pop p-6 font-mono" style={{ clipPath: "polygon(0 0,100% 0,100% calc(100% - 10px),97% 100%,94% calc(100% - 10px),91% 100%,88% calc(100% - 10px),85% 100%,82% calc(100% - 10px),79% 100%,76% calc(100% - 10px),73% 100%,70% calc(100% - 10px),67% 100%,64% calc(100% - 10px),61% 100%,58% calc(100% - 10px),55% 100%,52% calc(100% - 10px),49% 100%,46% calc(100% - 10px),43% 100%,40% calc(100% - 10px),37% 100%,34% calc(100% - 10px),31% 100%,28% calc(100% - 10px),25% 100%,22% calc(100% - 10px),19% 100%,16% calc(100% - 10px),13% 100%,10% calc(100% - 10px),7% 100%,4% calc(100% - 10px),1% 100%,0 calc(100% - 10px))" }}>
        <div className="text-center mb-4">
          <div className="font-display text-2xl">Z-RAPORU</div>
          <div className="text-xs opacity-60">Yegane Pilavcısı · {new Date(report.generatedAt).toLocaleString("tr-TR")}</div>
        </div>
        <div className="flex flex-col gap-1.5">
          {line("TOPLAM CİRO", report.totalRevenue, true)}
          {Object.entries(report.totalsByMethodLabeled || {}).map(([l, a]) => (
            <div key={l} className="flex justify-between text-sm opacity-70"><span>· {l}</span><span>{formatCurrency(a)}</span></div>
          ))}
          <div className="border-t-2 border-dashed border-deep/40 my-2" />
          {line("Açılış nakdi", report.openingCash)}
          {line("Nakit giriş", report.cashIn)}
          {line("Nakit çıkış", -report.cashOut)}
          {line("Beklenen kasa", report.expectedCash, true)}
          {line("Sayılan kasa", report.closingCashCounted, true)}
          <div className={`flex justify-between font-bold text-lg ${Math.abs(report.difference) < 0.01 ? "text-emerald-700" : "text-burgundy"}`}>
            <span>FARK</span><span>{formatCurrency(report.difference)}</span>
          </div>
          <div className="border-t-2 border-dashed border-deep/40 my-2" />
          <div className="flex justify-between text-xs opacity-70"><span>Kapanan adisyon</span><span>{report.ticketsClosedCount}</span></div>
          <div className="flex justify-between text-xs opacity-70"><span>İptal edilen ürün</span><span>{report.voidCount}</span></div>
          <div className="flex justify-between text-xs opacity-70"><span>İkram edilen ürün</span><span>{report.compCount}</span></div>
        </div>
        <div className="flex gap-2 mt-5">
          <button onClick={() => window.print()} className="flex-1 rounded-xl border-2 border-edge py-2 font-bold text-sm flex items-center justify-center gap-2 hover:bg-gold-light"><Printer size={15} /> Yazdır</button>
          <button onClick={onDismiss} className="flex-1 rounded-xl border-2 border-edge bg-deep text-paper py-2 font-bold text-sm">Tamam</button>
        </div>
      </div>
    </motion.div>
  );
}

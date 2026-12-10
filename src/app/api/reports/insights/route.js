import connectDB from "@/lib/db";
import Payment from "@/models/Payment";
import Ticket from "@/models/Ticket";
import { withApi, jsonOk, resolveBranchId } from "@/lib/apiUtils";
import { getBusinessDayCutoffHour } from "@/lib/businessDay";

const OFFSET_MS = 3 * 3600 * 1000; // İstanbul UTC+3
const DAY_MS = 86400000;

function lineRevenue(item) {
  const opt = (item.selectedOptions || []).reduce((s, o) => s + (o.priceDelta || 0), 0);
  const base = (item.unitPriceSnapshot + opt) * item.quantity;
  if (item.isComp) return 0;
  if (item.discount?.type === "percent") return base - (base * (item.discount.value || 0)) / 100;
  if (item.discount?.type === "amount") return base - Math.min(item.discount.value || 0, base);
  return base;
}

// Akıllı analiz: son N günün saat × gün ısı haritası, ortalama adisyon, en çok satan
// ürünler, önceki dönemle kıyas ve "bugün bu gidişle nasıl biter" tahmini.
export const GET = withApi("reports:view", async (req, ctx, session) => {
  await connectDB();
  const branchId = resolveBranchId(req, session);
  const url = new URL(req.url);
  const days = Math.min(Math.max(Number(url.searchParams.get("days")) || 30, 7), 90);
  const cutoff = await getBusinessDayCutoffHour(branchId);
  const cutoffMs = cutoff * 3600 * 1000;

  const now = Date.now();
  const from = new Date(now - days * DAY_MS);
  const prevFrom = new Date(now - 2 * days * DAY_MS);

  const [payments, prevAgg] = await Promise.all([
    Payment.find({ branchId, createdAt: { $gte: from } }).select("ticketId amount createdAt").lean(),
    Payment.aggregate([
      { $match: { branchId: payments0(branchId), createdAt: { $gte: prevFrom, $lt: from } } },
      { $group: { _id: null, total: { $sum: "$amount" }, tickets: { $addToSet: "$ticketId" } } },
    ]).catch(() => []),
  ]);

  // heatmap[weekday 0=Pzt..6=Paz][saat 0-23]
  const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const dayTotals = new Map(); // iş günü -> { total, items:[{offsetH, amount}] }
  let total = 0;
  const ticketIds = new Set();

  for (const p of payments) {
    const local = new Date(p.createdAt.getTime() + OFFSET_MS);
    const biz = new Date(p.createdAt.getTime() + OFFSET_MS - cutoffMs);
    const wd = (biz.getUTCDay() + 6) % 7;
    heat[wd][local.getUTCHours()] += p.amount;
    const key = biz.toISOString().slice(0, 10);
    const dayStart = Date.UTC(biz.getUTCFullYear(), biz.getUTCMonth(), biz.getUTCDate()) + cutoffMs - OFFSET_MS;
    const e = dayTotals.get(key) || { total: 0, pays: [] };
    e.total += p.amount;
    e.pays.push({ off: (p.createdAt.getTime() - dayStart) / 3600000, amount: p.amount });
    dayTotals.set(key, e);
    total += p.amount;
    ticketIds.add(String(p.ticketId));
  }

  const weekdayTotals = Array(7).fill(0);
  const weekdayDays = Array.from({ length: 7 }, () => new Set());
  for (const [key, e] of dayTotals) {
    const wd = (new Date(key + "T12:00:00Z").getUTCDay() + 6) % 7;
    weekdayTotals[wd] += e.total;
    weekdayDays[wd].add(key);
  }
  const weekdayAvg = weekdayTotals.map((t, i) => (weekdayDays[i].size ? t / weekdayDays[i].size : 0));

  const hourTotals = Array(24).fill(0);
  heat.forEach((row) => row.forEach((v, h) => (hourTotals[h] += v)));

  // Bugün tahmini
  const todayKey = new Date(now + OFFSET_MS - cutoffMs).toISOString().slice(0, 10);
  const todayStart = Date.UTC(...todayKey.split("-").map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)))) + cutoffMs - OFFSET_MS;
  const offNow = (now - todayStart) / 3600000;
  const today = dayTotals.get(todayKey)?.total || 0;
  let projection = null;
  const fracs = [];
  for (const [key, e] of dayTotals) {
    if (key === todayKey || e.total <= 0) continue;
    const upto = e.pays.filter((x) => x.off <= offNow).reduce((s, x) => s + x.amount, 0);
    fracs.push(upto / e.total);
  }
  if (fracs.length >= 3 && today > 0) {
    const s = fracs.reduce((a, b) => a + b, 0) / fracs.length;
    if (s > 0.08 && s < 0.995) projection = Math.round(today / s);
  }
  const pastTotals = [...dayTotals].filter(([k]) => k !== todayKey).map(([, e]) => e.total);
  const avgDay = pastTotals.length ? pastTotals.reduce((a, b) => a + b, 0) / pastTotals.length : 0;

  // En çok satan ürünler
  const tickets = ticketIds.size
    ? await Ticket.find({ _id: { $in: [...ticketIds] } }).select("items").lean()
    : [];
  const prod = new Map();
  let plates = 0;
  for (const t of tickets) {
    for (const it of t.items) {
      if (it.isVoided) continue;
      const e = prod.get(it.nameSnapshot) || { name: it.nameSnapshot, quantity: 0, revenue: 0 };
      e.quantity += it.quantity;
      e.revenue += lineRevenue(it);
      prod.set(it.nameSnapshot, e);
      plates += it.quantity;
    }
  }
  const topProducts = [...prod.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8)
    .map((p) => ({ ...p, revenue: Math.round(p.revenue) }));

  return jsonOk({
    days,
    cutoff,
    total: Math.round(total),
    prevTotal: Math.round(prevAgg[0]?.total || 0),
    ticketCount: ticketIds.size,
    prevTicketCount: prevAgg[0]?.tickets?.length || 0,
    avgTicket: ticketIds.size ? Math.round(total / ticketIds.size) : 0,
    activeDays: dayTotals.size,
    avgDay: Math.round(avgDay),
    heat: heat.map((r) => r.map((v) => Math.round(v))),
    weekdayAvg: weekdayAvg.map((v) => Math.round(v)),
    hourTotals: hourTotals.map((v) => Math.round(v)),
    today: Math.round(today),
    projection,
    topProducts,
    plates,
  });
});

function payments0(branchId) {
  // aggregate $match için ObjectId gerekir
  // eslint-disable-next-line global-require
  const mongoose = require("mongoose");
  return new mongoose.Types.ObjectId(branchId);
}

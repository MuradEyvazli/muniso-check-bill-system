import connectDB from "@/lib/db";
import Shift from "@/models/Shift";
import Payment from "@/models/Payment";
import CashMovement from "@/models/CashMovement";
import Ticket from "@/models/Ticket";
import Table from "@/models/Table";
import { withApi, jsonOk, resolveBranchId } from "@/lib/apiUtils";
import { PAYMENT_METHOD_LABELS } from "@/lib/constants";

// Açık vardiyanın canlı özeti: ödeme yöntemi kırılımı, kasadaki beklenen nakit,
// nakit hareketleri, son ödemeler ve hâlâ açık adisyonlar.
export const GET = withApi(null, async (req, ctx, session) => {
  await connectDB();
  const branchId = resolveBranchId(req, session);
  const shift = await Shift.findOne({ branchId, status: "acik" }).lean();
  if (!shift) return jsonOk({ shift: null });

  const [payments, movements, openTickets] = await Promise.all([
    Payment.find({ shiftId: shift._id }).sort({ createdAt: -1 }).lean(),
    CashMovement.find({ shiftId: shift._id }).sort({ createdAt: -1 }).lean(),
    Ticket.find({ branchId, status: "acik" }).select("ticketNo tableId grandTotal paidTotal items").lean(),
  ]);

  const byMethod = {};
  let revenue = 0;
  for (const p of payments) {
    byMethod[p.method] = (byMethod[p.method] || 0) + p.amount;
    revenue += p.amount;
  }
  const cashIn = movements.filter((m) => m.type === "giris").reduce((s, m) => s + m.amount, 0);
  const cashOut = movements.filter((m) => m.type === "cikis").reduce((s, m) => s + m.amount, 0);
  const cashSales = byMethod.nakit || 0;
  const expectedCash = Math.round((shift.openingCash + cashSales + cashIn - cashOut) * 100) / 100;

  const tableIds = [...new Set(openTickets.map((t) => t.tableId).filter(Boolean).map(String))];
  const tables = tableIds.length ? await Table.find({ _id: { $in: tableIds } }).select("name").lean() : [];
  const tName = new Map(tables.map((t) => [String(t._id), t.name]));
  const ticketMap = new Map();
  const recentTicketIds = [...new Set(payments.slice(0, 8).map((p) => String(p.ticketId)))];
  const rt = recentTicketIds.length
    ? await Ticket.find({ _id: { $in: recentTicketIds } }).select("ticketNo tableId").lean()
    : [];
  const rtTables = rt.map((t) => t.tableId).filter(Boolean);
  const rtT = rtTables.length ? await Table.find({ _id: { $in: rtTables } }).select("name").lean() : [];
  rtT.forEach((t) => tName.set(String(t._id), t.name));
  rt.forEach((t) => ticketMap.set(String(t._id), t));

  const openAmount = openTickets.reduce(
    (s, t) => s + Math.max((t.grandTotal || 0) - (t.paidTotal || 0), 0),
    0
  );

  return jsonOk({
    shift,
    revenue: Math.round(revenue * 100) / 100,
    paymentCount: payments.length,
    byMethod: Object.entries(byMethod).map(([method, amount]) => ({
      method,
      label: PAYMENT_METHOD_LABELS[method] || method,
      amount: Math.round(amount * 100) / 100,
    })),
    cashIn,
    cashOut,
    expectedCash,
    movements: movements.slice(0, 20).map((m) => ({
      _id: m._id,
      type: m.type,
      amount: m.amount,
      reason: m.reason,
      at: m.createdAt,
    })),
    recentPayments: payments.slice(0, 8).map((p) => {
      const t = ticketMap.get(String(p.ticketId));
      return {
        _id: p._id,
        amount: p.amount,
        method: PAYMENT_METHOD_LABELS[p.method] || p.method,
        at: p.createdAt,
        label: t?.tableId ? tName.get(String(t.tableId)) || "Masa" : "Sipariş",
      };
    }),
    openTicketCount: openTickets.length,
    openTables: [...new Set(openTickets.map((t) => tName.get(String(t.tableId))).filter(Boolean))],
    openAmount: Math.round(openAmount * 100) / 100,
  });
});

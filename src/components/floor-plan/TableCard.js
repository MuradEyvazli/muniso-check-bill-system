"use client";

import { formatCurrency } from "@/lib/format";

// Her masa bir "bilet" gibi: boş = kağıt, dolu = domates kırmızısı, ödeme bekliyor = safran.
const STATUS = {
  bos: { label: "Boş", box: "bg-ink-card text-white border-dashed", dot: "bg-emerald-500" },
  dolu: { label: "Dolu", box: "bg-burgundy text-paper border-solid", dot: "bg-paper" },
  odeme_bekliyor: { label: "Ödeme Bekliyor", box: "bg-gold-light text-deep border-solid", dot: "bg-deep" },
};

function tableNumber(name) {
  const match = String(name || "").match(/\d+/);
  return match ? match[0] : name;
}

export default function TableCard({ table, onClick }) {
  const st = STATUS[table.status] || STATUS.bos;
  const occupied = table.status !== "bos";
  const waiting = table.status === "odeme_bekliyor";

  return (
    <button
      onClick={onClick}
      className={`tap-target group relative flex flex-col justify-between overflow-hidden rounded-[22px] border-2 border-edge ${st.box} h-44 sm:h-52 w-full text-left shadow-[0_5px_0_0_rgb(var(--c-edge))] transition-all duration-150 hover:-translate-y-1.5 hover:rotate-[-1deg] hover:shadow-[0_9px_0_0_rgb(var(--c-edge))] active:translate-y-1 active:shadow-none`}
    >
      {/* dev arka plan rakamı */}
      <span className="pointer-events-none absolute -right-2 -bottom-6 font-display text-[9rem] sm:text-[11rem] leading-none opacity-[0.09] select-none transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6">
        {tableNumber(table.name)}
      </span>

      <div className="relative flex items-center justify-between px-4 pt-4">
        <span className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.14em]">
          <span className={`w-2.5 h-2.5 rounded-full ${st.dot} ${waiting ? "animate-pulseSoft" : ""}`} />
          {st.label}
        </span>
        {occupied && (
          <span className="rounded-full border-2 border-current px-2 py-0.5 text-[10px] font-extrabold">
            {table.elapsedMinutes} dk
          </span>
        )}
      </div>

      <div className="relative px-4 pb-4">
        <div className="font-display text-6xl sm:text-7xl leading-[0.85]">{tableNumber(table.name)}</div>
        <div className="mt-2 flex items-end justify-between">
          <span className="text-[11px] font-bold opacity-60">
            {table.capacity ? `${table.capacity} kişilik` : "Masa"}
          </span>
          {occupied && <span className="font-display text-xl">{formatCurrency(table.openAmount)}</span>}
        </div>
      </div>
    </button>
  );
}

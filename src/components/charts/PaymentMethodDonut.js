"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { formatCurrency } from "@/lib/format";

const COLORS = ["#D63A1F", "#17130F", "#F2B632", "#2F7D52", "#3B6FD4", "#8B5CF6"];

// Ödeme yöntemine göre ciro dağılımını donut grafik olarak çizer.
// data: [{ name, value }]
export default function PaymentMethodDonut({ data }) {
  const filtered = (data || []).filter((d) => d.value > 0);

  if (filtered.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-white/30 text-sm">
        Bu görünümde ödeme kaydı yok.
      </div>
    );
  }

  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={filtered}
            dataKey="value"
            nameKey="name"
            innerRadius="58%"
            outerRadius="85%"
            paddingAngle={3}
            stroke="#FFFCF5"
            strokeWidth={2}
          >
            {filtered.map((entry, i) => (
              <Cell key={entry.name} fill={COLORS[i % COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{
              background: "#FFFCF5",
              border: "2px solid #17130F",
              borderRadius: 12,
              color: "#17130F",
            }}
            formatter={(value, name) => [formatCurrency(value), name]}
          />
          <Legend
            iconType="circle"
            iconSize={8}
            formatter={(value) => <span style={{ color: "#17130F", fontSize: 12 }}>{value}</span>}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

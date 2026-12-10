"use client";

import { useEffect, useRef } from "react";
import { animate } from "framer-motion";

// Sayı değişince eski değerden yeniye kısa bir sayma animasyonu yapar.
// React state'i her karede güncellemek yerine metni doğrudan DOM'a yazar —
// animasyon sırasında hiç yeniden render olmaz.
export default function AnimatedNumber({ value, format }) {
  const ref = useRef(null);
  const prev = useRef(Number(value) || 0);
  const fmt = useRef(format);
  fmt.current = format;

  useEffect(() => {
    const target = Number(value) || 0;
    const from = prev.current;
    const write = (v) => {
      if (!ref.current) return;
      const r = Math.round(v * 100) / 100;
      ref.current.textContent = String(fmt.current ? fmt.current(r) : r);
    };
    if (from === target) {
      write(target);
      return;
    }
    const controls = animate(from, target, { duration: 0.6, ease: [0.16, 1, 0.3, 1], onUpdate: write });
    prev.current = target;
    return () => controls.stop();
  }, [value]);

  const initial = Math.round((Number(value) || 0) * 100) / 100;
  return <span ref={ref}>{format ? format(initial) : initial}</span>;
}

export function useAnimatedNumber(value) {
  return Number(value) || 0;
}

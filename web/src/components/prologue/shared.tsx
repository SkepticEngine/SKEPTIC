"use client";

import { useEffect, useRef } from "react";

/** Small helpers for the prologue: case number, labels, and the dust in the lamp's beam. */

export const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** Case numbers count days from 1 January 2026 (case 0001). */
export function caseNumber(day: string) {
  const n = Math.floor((Date.parse(`${day}T00:00:00Z`) - Date.parse("2026-01-01T00:00:00Z")) / 86_400_000) + 1;
  return String(Math.max(1, n)).padStart(4, "0");
}

export const humanize = (s: string) => s.replace(/[-_]/g, " ");
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Slow floating dust, drifting with the pointer. Static when the reader prefers reduced motion. */
export function Dust({ px, py }: { px: React.RefObject<number>; py: React.RefObject<number> }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);
    const count = Math.round(Math.min(90, (w * h) / 16000));
    const motes = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: 0.2 + Math.random() * 0.8,
      r: 0.4 + Math.random() * 1.4,
      v: 0.00004 + Math.random() * 0.00012,
      t: Math.random() * Math.PI * 2,
    }));
    let raf = 0;
    let last = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      ctx.clearRect(0, 0, w, h);
      for (const m of motes) {
        if (!still) {
          m.y -= m.v * dt * m.z;
          m.x += Math.sin(now / 4000 + m.t) * 0.00002 * dt;
          if (m.y < -0.02) {
            m.y = 1.02;
            m.x = Math.random();
          }
        }
        const x = m.x * w + (px.current ?? 0) * 18 * m.z;
        const y = m.y * h + (py.current ?? 0) * 12 * m.z;
        const a = (0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now / 900 + m.t))) * m.z;
        const g = ctx.createRadialGradient(x, y, 0, x, y, m.r * 3);
        g.addColorStop(0, `rgba(240, 214, 150, ${a})`);
        g.addColorStop(1, "rgba(240, 214, 150, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, m.r * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [px, py]);
  return <canvas ref={ref} aria-hidden />;
}

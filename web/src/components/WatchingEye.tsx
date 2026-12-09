"use client";

import { useEffect, useRef } from "react";

/** Max pupil travel in SVG units. */
const MAX_X = 30;
const MAX_Y = 16;
/** Lower = lazier, calmer follow. */
const EASE = 0.06;

/**
 * The SKEPTIC eye: a magnifier ring with an eye inside whose pupil slowly
 * follows the cursor, plus an occasional blink. Drawn after the logo.
 */
export function WatchingEye({ className = "" }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const pupilRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    const pupil = pupilRef.current;
    if (!svg || !pupil) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let tx = 0;
    let ty = 0;
    let x = 0;
    let y = 0;
    let raf = 0;

    const step = () => {
      x += (tx - x) * EASE;
      y += (ty - y) * EASE;
      pupil.setAttribute("transform", `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.05 ? requestAnimationFrame(step) : 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(step);
    };

    const onMove = (e: PointerEvent) => {
      const r = svg.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width * 0.47);
      const dy = e.clientY - (r.top + r.height * 0.45);
      const d = Math.hypot(dx, dy) || 1;
      const reach = Math.min(1, d / (r.width * 0.9));
      tx = (dx / d) * MAX_X * reach;
      ty = (dy / d) * MAX_Y * reach;
      kick();
    };
    const onLeave = () => {
      tx = 0;
      ty = 0;
      kick();
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      cancelAnimationFrame(raf);
    };
  }, []);

  const almond = "M86 188 C130 128 180 104 220 104 C260 104 306 128 350 188 C306 248 260 272 220 272 C180 272 130 248 86 188 Z";

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 440 440"
      className={className}
      role="img"
      aria-label="The SKEPTIC eye"
    >
      <defs>
        <clipPath id="eye-clip">
          <path d={almond} />
        </clipPath>
      </defs>

      {/* Magnifier ring, open where the handle leaves it */}
      <circle
        cx="220"
        cy="188"
        r="168"
        fill="none"
        stroke="var(--text)"
        strokeWidth="26"
        strokeDasharray="930 126"
        strokeDashoffset="-195"
      />

      <g className="eye-blink">
        <path d={almond} fill="none" stroke="var(--text)" strokeWidth="16" strokeLinejoin="round" />
        <g clipPath="url(#eye-clip)">
          <g ref={pupilRef}>
            <circle cx="218" cy="188" r="56" fill="none" stroke="var(--border-strong)" strokeWidth="1.5" />
            <circle cx="218" cy="188" r="40" fill="var(--text)" />
            <circle cx="218" cy="188" r="17" fill="var(--bg)" />
            <circle cx="206" cy="176" r="5" fill="var(--bg)" opacity="0.5" />
          </g>
        </g>
      </g>

      {/* Handle */}
      <path d="M330 298 L404 372" stroke="var(--accent)" strokeWidth="30" strokeLinecap="butt" />
    </svg>
  );
}

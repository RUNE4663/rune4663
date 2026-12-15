"use client";

import { useEffect, useRef } from "react";

type Spark = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string };
const CLICKABLE = "a[href], button:not(:disabled), [role='button'], [role='tab'], summary, label:has(> input)";

/**
 * Site-wide feel: the cracked-lava world behind every page, whose seams heat up around the cursor,
 * cards that warm up under the cursor (.heat reads --mx/--my), and sparks in the theme's ember
 * colors on every click. One canvas, idle unless sparks are alive.
 */
export function Interactions() {
  const ref = useRef<HTMLCanvasElement>(null);
  const lamp = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let sparks: Spark[] = [];
    let raf = 0, pending: PointerEvent | null = null, moveRaf = 0;

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    window.addEventListener("resize", fit);

    const onMove = (e: PointerEvent) => {
      pending = e;
      if (moveRaf) return;
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0;
        const ev = pending;
        if (ev && ev.pointerType === "mouse" && lamp.current) {
          lamp.current.style.transform = `translate3d(${ev.clientX}px, ${ev.clientY}px, 0)`;
          lamp.current.style.opacity = "1";
        }
        const el = ev && (ev.target as Element | null)?.closest?.(".heat");
        if (!ev || !(el instanceof HTMLElement)) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${ev.clientX - r.left}px`);
        el.style.setProperty("--my", `${ev.clientY - r.top}px`);
      });
    };

    const frame = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const dark = document.documentElement.classList.contains("dark");
      ctx.globalCompositeOperation = dark ? "lighter" : "source-over";
      sparks = sparks.filter((s) => (s.life += 16) < s.max);
      for (const s of sparks) {
        s.vy += 0.045;
        s.vx *= 0.985;
        s.x += s.vx;
        s.y += s.vy;
        const k = 1 - s.life / s.max;
        ctx.globalAlpha = k;
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * (0.4 + k * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = sparks.length ? requestAnimationFrame(frame) : 0;
    };

    const onDown = (e: PointerEvent) => {
      if (still.matches || !(e.target as Element | null)?.closest?.(CLICKABLE)) return;
      const css = getComputedStyle(document.documentElement);
      const colors = [css.getPropertyValue("--spark-a").trim(), css.getPropertyValue("--spark-b").trim(), css.getPropertyValue("--accent").trim()];
      for (let i = 0; i < 14; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
        const v = 1.6 + Math.random() * 3.2;
        sparks.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: 380 + Math.random() * 420, size: 1.2 + Math.random() * 2, color: colors[i % 3] || "#ff8a2a" });
      }
      if (!raf) raf = requestAnimationFrame(frame);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(moveRaf);
      window.removeEventListener("resize", fit);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
    };
  }, []);

  return (
    <>
      <div className="world" aria-hidden>
        <div className="world-veins">
          <div ref={lamp} className="world-lamp" />
        </div>
      </div>
      <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-[70] size-full" />
    </>
  );
}

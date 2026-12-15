"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const LavaSplash = dynamic(() => import("./lava-splash"), { ssr: false });
// Set by automated runs (e2e, screenshots) so they land straight on the page.
export const SKIP_KEY = "rune4663-skip-intro";
const MOLTEN = "radial-gradient(circle at 50% 55%, #fff6dc 0%, #ffc15a 24%, #ff6a14 52%, #8c1e04 100%)";

type Phase = "off" | "gate" | "reveal" | "fade";

const canGate = () => {
  try {
    if (sessionStorage.getItem(SKIP_KEY) && !location.search.includes("intro")) return false;
  } catch {}
  return "WebGL2RenderingContext" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches;
};

/**
 * Every arrival on the landing page opens on the lava gate. On a full load a head script sets
 * html.splash before paint; on a client navigation (or the header logo clicked on this page)
 * it is set here, before paint as well, so the page never flashes underneath.
 */
export function Splash() {
  const [phase, setPhase] = useState<Phase>("off");
  const [ready, setReady] = useState(false);
  const [diving, setDiving] = useState(false);
  const shown = ready && !diving;
  const veil = useRef<HTMLDivElement>(null);
  const html = () => document.documentElement;

  useLayoutEffect(() => {
    if (!html().classList.contains("splash") && canGate()) html().classList.add("splash");
    if (html().classList.contains("splash")) setPhase("gate");
    // Leaving mid-gate (the back button) must not keep the next page locked.
    return () => html().classList.remove("splash", "emerge");
  }, []);

  // The header logo on the landing page itself replays the gate.
  useEffect(() => {
    const replay = () => {
      if (!canGate() || html().classList.contains("splash")) return;
      window.scrollTo({ top: 0, behavior: "instant" });
      html().classList.add("splash");
      setReady(false);
      setDiving(false);
      setPhase("gate");
    };
    window.addEventListener("rune:intro", replay);
    return () => window.removeEventListener("rune:intro", replay);
  }, []);

  const done = useCallback(() => {
    html().classList.remove("splash");
  }, []);

  const skip = useCallback(() => {
    done();
    setPhase("fade");
    setTimeout(() => setPhase("off"), 520);
  }, [done]);

  useEffect(() => {
    if (phase !== "gate") return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && skip();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, skip]);

  // Surfacing: a hole opens in the molten veil where the stone went down, and the hero rises through it.
  const onDived = useCallback(
    (x: number, y: number) => {
      done();
      html().classList.add("emerge");
      setPhase("reveal");
      const max = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 160;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 1150);
        const r = (1 - (1 - k) ** 3) * max;
        const m = `radial-gradient(circle at ${x}px ${y}px, transparent ${r}px, #000 ${r + 140}px)`;
        if (veil.current) veil.current.style.maskImage = veil.current.style.webkitMaskImage = m;
        if (k < 1) requestAnimationFrame(step);
        else setPhase("off");
      };
      requestAnimationFrame(step);
      setTimeout(() => html().classList.remove("emerge"), 1700);
    },
    [done],
  );

  return (
    <div
      className="splash-root fixed inset-0 z-[60] bg-[#0c0503] text-[#ffe6c4] transition-opacity duration-500"
      data-phase={phase}
      style={phase === "fade" ? { opacity: 0 } : phase === "reveal" ? { background: "transparent" } : undefined}
      role={phase === "gate" ? "dialog" : undefined}
      aria-modal={phase === "gate" ? true : undefined}
      aria-label="Enter RUNE4663"
    >
      {phase === "gate" || phase === "fade" ? (
        <>
          <LavaSplash onDived={onDived} onReady={() => setReady(true)} onPick={() => setDiving(true)} />
          <div className={`pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-5 transition-opacity duration-700 md:p-8 ${shown ? "opacity-100" : "opacity-0"}`}>
            <Image src="/brand/wordmark.png" alt="RUNE4663" width={669} height={160} priority className="h-8 w-auto md:h-10" />
            <button type="button" onClick={skip} className="pointer-events-auto rounded-full border border-[#ffd9a0]/25 bg-[#1a0904]/60 px-4 py-2 text-[13px] text-[#ffe6c4] backdrop-blur transition-colors hover:border-[#ffd9a0]/60 hover:bg-[#2a0f06]/80">
              Skip intro
            </button>
          </div>
          <div className={`pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0c0503]/85 via-[#0c0503]/40 to-transparent px-5 pb-8 pt-24 text-center transition-[opacity,transform] duration-1000 md:pb-12 ${shown ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"}`}>
            <p className="font-rune text-[18px] text-[#ffb347]">ᚱᚢᚾᛖ · ᚲᛁᛏᛞᛚᛟ</p>
            <h1 className="t-h2 mt-3 text-[#fff1dc]">Pick a stone. Dive in.</h1>
            <p className="mx-auto mt-3 max-w-[440px] text-[15px] leading-[1.55] text-[#e9c9a4]">Seven runes drift on the forge. Every one of them is a way into RUNE4663.</p>
          </div>
          {!ready ? <p className="absolute inset-0 grid place-items-center font-mono text-[12px] text-[#e9c9a4]/70">Heating the forge</p> : null}
        </>
      ) : null}
      {phase === "reveal" ? <div ref={veil} className="absolute inset-0" style={{ background: MOLTEN }} /> : null}
      {phase === "off" ? (
        // Server-rendered, so a slow connection sees the forge warming up instead of a blank screen.
        <div className="absolute inset-0 grid place-items-center">
          <div className="splash-glow absolute inset-0" aria-hidden />
          <div className="relative flex flex-col items-center gap-5">
            <Image src="/brand/wordmark.png" alt="RUNE4663" width={669} height={160} priority className="h-10 w-auto md:h-14" />
            <p className="font-mono text-[12px] text-[#e9c9a4]/80">Heating the forge</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { useDarkMode } from "@/components/providers";

const RuneStone3D = dynamic(() => import("./rune-stone-3d"), { ssr: false });
const EASE = [0.22, 1, 0.36, 1] as const;

function useCan3D() {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gl = (() => {
      try {
        return Boolean(document.createElement("canvas").getContext("webgl2"));
      } catch {
        return false;
      }
    })();
    // Load the WebGL bundle after first paint; the painted stone holds the spot until the 3D one fades in.
    if (!still && gl) {
      const t = window.setTimeout(() => setOk(true), 400);
      return () => clearTimeout(t);
    }
  }, []);
  return ok;
}

export function Hero({ children }: { children?: React.ReactNode }) {
  const can3d = useCan3D();
  const dark = useDarkMode();
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  return (
    <section className="relative isolate -mt-[72px] overflow-hidden">
      <Image src="/artwork-light.jpg" alt="" fill priority sizes="100vw" className="-z-20 object-cover object-[70%_center] dark:hidden" />
      <Image src="/artwork-dark.jpg" alt="" fill priority sizes="100vw" className="-z-20 hidden object-cover object-[70%_center] dark:block" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-bg/85 via-bg/45 to-transparent md:via-bg/20" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 -z-10 h-48 bg-gradient-to-t from-bg to-transparent" aria-hidden />

      <div className="wrap grid min-h-[100svh] grid-rows-[1fr_auto] pt-[72px]">
        <div className="grid items-center gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: EASE }} className="max-w-[640px] py-12 xl:max-w-[720px] 2xl:max-w-[860px]">
            <p className="font-rune text-[22px] leading-none text-accent-ink md:text-[26px]" aria-label="RUNE 4663 in runes">
              ᚱᚢᚾᛖ <span className="font-mono text-[18px] md:text-[20px]">4663</span>
            </p>
            <h1 className="mt-6 text-[40px] font-medium leading-[1.04] tracking-[-0.02em] md:text-[64px] md:tracking-[-0.03em] xl:text-[72px] 2xl:text-[88px]">
              Bitcoin Runes.
              <br />
              Building on Robinhood Chain.
            </h1>
            <p className="mt-6 max-w-[34rem] text-[18px] leading-[1.6] text-fg-2 md:text-[19px]">
              Launch with ETH. 0% platform fees. Every step from the Bitcoin etching to the first trade leaves a receipt anyone can check.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/launch" className="group inline-flex h-12 items-center gap-2 rounded-[10px] bg-accent px-5 text-[15px] font-medium text-on-accent transition-[transform,background-color] duration-150 ease-out hover:bg-accent/90 active:scale-[0.97]">
                Launch a Rune
                <ArrowRight size={18} strokeWidth={1.5} className="transition-transform duration-150 ease-out group-hover:translate-x-0.5" />
              </Link>
              <Link href="/runes" className="inline-flex h-12 items-center rounded-[10px] border border-line-strong bg-surface/70 px-5 text-[15px] font-medium text-fg backdrop-blur transition-colors duration-150 hover:bg-surface active:scale-[0.97]">
                Browse markets
              </Link>
            </div>
          </motion.div>

          <div className="relative -mx-5 h-[min(92vw,420px)] md:mx-0 md:h-[min(72vh,680px)]">
            <Image
              src="/brand/rune-stone.png"
              alt={can3d ? "" : "RUNE4663 rune stone"}
              width={568}
              height={720}
              priority
              className={`absolute left-1/2 top-1/2 h-[74%] w-auto -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`}
            />
            {can3d ? <RuneStone3D dark={dark} onReady={onReady} /> : null}
            <p className={`pointer-events-none absolute inset-x-0 bottom-1 text-center font-mono text-[12px] text-fg-2 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
              Drag to turn · tap to strike the rune
            </p>
          </div>
        </div>
        {children}
      </div>
    </section>
  );
}

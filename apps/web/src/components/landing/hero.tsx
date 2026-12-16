"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, Copy, ExternalLink } from "lucide-react";
import { motion } from "framer-motion";
import { useCallback, useState } from "react";
import { ArtBackdrop, useCanAnimate } from "@/components/fx/art-backdrop";
import { useDarkMode } from "@/components/providers";
import { network } from "@/config/networks";

const RuneStone3D = dynamic(() => import("./rune-stone-3d"), { ssr: false });
const EASE = [0.22, 1, 0.36, 1] as const;

/** The logo as a scene: a live 3D R stone beside the carved UNE4663, over the living artwork. */
export function Hero({ children, ca }: { children?: React.ReactNode; ca?: string | null }) {
  const can3d = useCanAnimate(300);
  const dark = useDarkMode();
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);

  return (
    <section className="relative isolate -mt-[72px] overflow-hidden">
      {/* The artwork dissolves into the world texture instead of ending on a hard edge. */}
      <div className="absolute inset-0 -z-10 [mask-image:linear-gradient(#000_78%,transparent)]">
        <ArtBackdrop priority />
        <div className="absolute inset-x-0 top-0 -z-10 h-40 bg-gradient-to-b from-bg/50 to-transparent" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-[58%] bg-gradient-to-t from-bg via-bg/75 to-transparent" aria-hidden />
      </div>

      <div className="wrap flex min-h-[100svh] flex-col pt-[72px]">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, ease: EASE }}
          className="flex flex-1 items-center justify-center py-8"
        >
          <div className="relative size-[26vw] shrink-0 md:size-[clamp(200px,20vw,380px)]">
            <Image
              src="/brand/rune-stone.png"
              alt={can3d ? "" : "RUNE4663 rune stone"}
              width={568}
              height={720}
              priority
              className={`absolute left-1/2 top-1/2 h-[76%] w-auto -translate-x-1/2 -translate-y-1/2 transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`}
            />
            {can3d ? <RuneStone3D dark={dark} onReady={onReady} /> : null}
          </div>
          <Image
            src="/brand/letters.png"
            alt="RUNE4663"
            width={940}
            height={155}
            priority
            className="-ml-[2vw] h-auto w-[62vw] min-w-0 drop-shadow-[0_10px_24px_rgb(60_18_0/0.45)] md:-ml-[1.5%] md:w-[clamp(484px,48.4vw,920px)] dark:drop-shadow-[0_10px_40px_rgb(245_120_30/0.25)]"
          />
        </motion.div>
        {/* Once the token is live its contract address takes the hint's place under the logo. */}
        {ca ? (
          <div className="-mt-2 mb-6 flex justify-center"><TokenCa ca={ca} /></div>
        ) : (
          <p className={`pointer-events-none -mt-2 mb-6 text-center font-mono text-[12px] text-fg-2 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
            Drag the stone · tap it to wake the volcano
          </p>
        )}

        <div className="flex flex-wrap items-end justify-between gap-6 pb-8">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.15, ease: EASE }} className="min-w-0 max-w-full">
            <p className="font-rune text-[20px] leading-none text-accent-ink" aria-label="RUNE 4663 in runes">
              ᚱᚢᚾᛖ <span className="font-mono text-[16px]">4663</span>
            </p>
            <h1 className="t-lead mt-4 max-w-[15em] text-balance">Bitcoin Runes. Building on Robinhood Chain.</h1>
            <p className="mt-3 text-[16px] text-fg-2">Launch with ETH. 0% platform fees.</p>
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.25, ease: EASE }} className="flex flex-wrap gap-3">
            <Link href="/launch" className="btn btn-primary btn-lg group">
              Launch a Rune <ArrowRight size={18} strokeWidth={1.75} className="transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
            <Link href="/runes" className="btn btn-ghost btn-lg">Browse Runes</Link>
          </motion.div>
        </div>
        {children}
      </div>
    </section>
  );
}

/** $RUNE4663 contract address: tap to copy, explorer link for EVM addresses. */
function TokenCa({ ca }: { ca: string }) {
  const [ok, setOk] = useState(false);
  const copy = () => { navigator.clipboard.writeText(ca); setOk(true); setTimeout(() => setOk(false), 1400); };
  return (
    <div className="glass inline-flex max-w-full items-center gap-1 rounded-full p-1 pl-4 font-mono text-[13px]">
      <span className="shrink-0 text-accent-ink">$RUNE4663 CA</span>
      <button type="button" onClick={copy} aria-label={`Copy contract address ${ca}`} className="lift inline-flex min-w-0 items-center gap-2 rounded-full px-3 py-1.5 text-fg transition-colors duration-150 hover:bg-accent/15">
        <span className="truncate">{ca}</span>
        {ok ? <Check size={14} strokeWidth={1.75} className="shrink-0 text-accent-ink" /> : <Copy size={14} strokeWidth={1.5} className="shrink-0" />}
      </button>
      {ca.startsWith("0x") ? (
        <a href={`${network.explorer}/token/${ca}`} target="_blank" rel="noreferrer" aria-label="Open the token on the explorer" className="grid size-8 shrink-0 place-items-center rounded-full text-fg-2 transition-colors duration-150 hover:bg-accent/15 hover:text-fg">
          <ExternalLink size={14} strokeWidth={1.5} />
        </a>
      ) : null}
    </div>
  );
}

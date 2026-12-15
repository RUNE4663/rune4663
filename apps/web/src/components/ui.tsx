import Link from "next/link";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { ArtBackdrop } from "@/components/fx/art-backdrop";
import { explorerTx } from "@/config/networks";
import { shortHash } from "@/lib/format";
import type { TxState } from "@/lib/use-tx";

export function PageHead({ kicker, title, children, aside }: { kicker: string; title: string; children?: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <header className="grid gap-6 border-b border-line pb-10 pt-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end md:pt-10">
      <div className="max-w-[860px]">
        <p className="kicker">{kicker}</p>
        <h1 className="t-h1 mt-4 text-balance">{title}</h1>
        {children ? <div className="mt-4 max-w-[640px] text-[16px] leading-[1.6] text-fg-2">{children}</div> : null}
      </div>
      {aside}
    </header>
  );
}

export function Panel({ title, meta, children, className = "" }: { title?: string; meta?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`heat rounded-[18px] border border-line bg-surface ${className}`}>
      {title ? (
        <div className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
          {meta ? <div className="font-mono text-[12px] text-fg-3">{meta}</div> : null}
        </div>
      ) : null}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[13px] text-fg-2">{label}</span>
      <div className="mt-1.5">{children}</div>
      {hint ? <span className="mt-1 block font-mono text-[11px] text-fg-3">{hint}</span> : null}
    </label>
  );
}

export const inputCls = "h-11 w-full rounded-[10px] border border-line-strong bg-bg px-3.5 text-[15px] text-fg placeholder:text-fg-3 transition-colors duration-150 focus:border-accent focus:outline-none";

export function Btn({ children, variant = "primary", className = "", ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "quiet" }) {
  return (
    <button {...p} className={`btn ${variant === "primary" ? "btn-primary" : "btn-ghost"} ${className}`}>
      {children}
    </button>
  );
}

export function TxLine({ state }: { state: TxState }) {
  if (state.status === "idle") return null;
  const tone = state.status === "error" ? "text-neg" : state.status === "done" ? "text-pos" : "text-fg-2";
  const label = { signing: "Confirm in your wallet", pending: "Waiting for the block", done: "Confirmed", error: state.message ?? "Failed" }[state.status];
  return (
    <p className={`mt-3 flex flex-wrap items-center gap-2 font-mono text-[12px] ${tone}`} role="status">
      {state.status === "signing" || state.status === "pending" ? <Loader2 size={14} strokeWidth={1.5} className="animate-spin" /> : null}
      {label}
      {state.hash ? (
        <a href={explorerTx(state.hash)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-fg-2 underline-offset-2 hover:underline">
          {shortHash(state.hash)} <ArrowUpRight size={12} strokeWidth={1.5} />
        </a>
      ) : null}
    </p>
  );
}

export function FirstOne({ title, children, href, cta }: { title: string; children: React.ReactNode; href: string; cta: string }) {
  return (
    <div className="heat rounded-[18px] border border-dashed border-line-strong bg-surface/60 p-8 text-center">
      <p className="font-rune text-[32px] text-accent-ink" aria-hidden>ᚲ</p>
      <p className="t-h3 mt-3">{title}</p>
      <p className="mx-auto mt-2 max-w-[460px] text-[15px] leading-[1.6] text-fg-2">{children}</p>
      <Link href={href} className="btn btn-primary mt-5">{cta}</Link>
    </div>
  );
}

/** Every inner page opens under the same living artwork as the landing page, fading into the page color. */
export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative isolate">
      <div className="pointer-events-none absolute inset-x-0 -top-[72px] -z-10 h-[460px] overflow-hidden" aria-hidden>
        <ArtBackdrop focus={[0.72, 0.32]} />
        <div className="absolute inset-0 bg-gradient-to-r from-bg via-bg/75 to-bg/5" />
        <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-bg to-transparent" />
      </div>
      <div className="wrap pb-24 pt-2">{children}</div>
    </main>
  );
}

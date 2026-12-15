import Link from "next/link";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { explorerTx } from "@/config/networks";
import { shortHash } from "@/lib/format";
import type { TxState } from "@/lib/use-tx";

export function PageHead({ kicker, title, children, aside }: { kicker: string; title: string; children?: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <header className="grid gap-6 border-b border-line pb-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
      <div className="max-w-[760px]">
        <p className="font-mono text-[13px] text-accent-ink">{kicker}</p>
        <h1 className="mt-2 text-[32px] font-medium leading-[1.1] tracking-[-0.02em] md:text-[40px]">{title}</h1>
        {children ? <div className="mt-3 text-[16px] leading-[1.6] text-fg-2">{children}</div> : null}
      </div>
      {aside}
    </header>
  );
}

export function Panel({ title, meta, children, className = "" }: { title?: string; meta?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[16px] border border-line bg-surface ${className}`}>
      {title ? (
        <div className="flex items-baseline justify-between gap-4 border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-medium">{title}</h2>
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
  const v = variant === "primary" ? "bg-accent text-on-accent hover:bg-accent/90" : "border border-line-strong bg-surface text-fg hover:bg-raised";
  return (
    <button {...p} className={`inline-flex h-11 items-center justify-center gap-2 rounded-[10px] px-5 text-[15px] font-medium transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 ${v} ${className}`}>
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
    <div className="rounded-[16px] border border-dashed border-line-strong bg-surface/60 p-8 text-center">
      <p className="font-rune text-[32px] text-accent-ink" aria-hidden>ᚲ</p>
      <p className="mt-3 text-[18px] font-medium">{title}</p>
      <p className="mx-auto mt-2 max-w-[460px] text-[15px] leading-[1.6] text-fg-2">{children}</p>
      <Link href={href} className="mt-5 inline-flex h-11 items-center rounded-[10px] bg-accent px-5 text-[15px] font-medium text-on-accent transition-[transform,background-color] duration-150 hover:bg-accent/90 active:scale-[0.97]">{cta}</Link>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-[1440px] px-5 pb-24 pt-8 md:px-8 md:pt-10">{children}</main>;
}

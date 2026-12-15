"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { network } from "@/config/networks";
import { WalletButton } from "./connect-button";
import { ThemeToggle } from "./theme-toggle";

const LINKS = [
  { href: "/runes", label: "Markets" },
  { href: "/launch", label: "Launch" },
  { href: "/pass", label: "Origin Pass" },
  { href: "/vault", label: "Vault" },
  { href: "/editions", label: "Editions" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/docs", label: "Docs" },
];

const NETWORKS = [
  { key: "testnet", label: "Testnet", url: "https://testnet.rune4663.com" },
  { key: "mainnet", label: "Mainnet", url: "https://rune4663.com" },
] as const;

const glass = "glass";

function XLogo() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

function NetworkSwitch({ className = "" }: { className?: string }) {
  const active = network.key === "mainnet" ? "mainnet" : "testnet";
  return (
    <div role="group" aria-label="Network" className={`h-10 items-center rounded-full p-1 ${glass} ${className}`}>
      {NETWORKS.map((n) =>
        n.key === active ? (
          <span key={n.key} aria-current="true" className="inline-flex h-full items-center gap-1.5 rounded-full bg-accent px-3 font-mono text-[12px] text-on-accent">
            <span className="size-1.5 rounded-full bg-current opacity-70" aria-hidden />
            {n.label}
          </span>
        ) : (
          <a key={n.key} href={n.url} className="inline-flex h-full items-center rounded-full px-3 font-mono text-[12px] text-fg-2 transition-colors duration-150 hover:bg-raised/70 hover:text-fg">
            {n.label}
          </a>
        ),
      )}
    </div>
  );
}

function XLink({ className = "" }: { className?: string }) {
  return (
    <a href="https://x.com/rune4663" target="_blank" rel="noreferrer" aria-label="RUNE4663 on X" className={`size-10 place-items-center rounded-full text-fg-2 transition-[color,transform,background-color] duration-150 hover:-translate-y-px hover:bg-surface hover:text-fg active:scale-[0.96] ${glass} ${className}`}>
      <XLogo />
    </a>
  );
}

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header className={`sticky top-0 z-40 transition-[background-color,box-shadow,backdrop-filter] duration-300 ${scrolled || open ? "glass-bar" : ""}`}>
      <div className="wrap grid h-[72px] grid-cols-[1fr_auto] items-center gap-4 xl:grid-cols-[1fr_auto_1fr]">
        <Link href="/" onClick={() => path === "/" && window.dispatchEvent(new Event("rune:intro"))} className="justify-self-start rounded-[8px]" aria-label="RUNE4663 home">
          <Image src="/brand/wordmark.png" alt="RUNE4663" width={669} height={160} priority className="h-8 w-auto drop-shadow-[0_1px_1px_rgb(70_24_0/0.45)] md:h-10 dark:drop-shadow-none" />
        </Link>

        <nav className={`hidden items-center gap-0.5 rounded-full p-1 xl:flex ${glass}`} aria-label="Main">
          {LINKS.map((l) => {
            const active = path === l.href || path.startsWith(l.href + "/");
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-4 py-2 text-[14px] transition-colors duration-150 ${active ? "bg-accent text-on-accent" : "text-fg-2 hover:bg-raised/70 hover:text-fg"}`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center justify-self-end gap-2">
          <XLink className="hidden md:grid" />
          <NetworkSwitch className="hidden md:flex" />
          <ThemeToggle />
          <WalletButton />
          <button
            type="button"
            className={`grid size-10 place-items-center rounded-full text-fg-2 transition-colors duration-150 hover:text-fg xl:hidden ${glass}`}
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="wrap border-t border-line pb-5 xl:hidden" aria-label="Mobile">
          <div className="grid sm:grid-cols-2 sm:gap-x-8">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className={`flex h-12 items-center border-b border-line text-[16px] transition-colors duration-150 hover:text-fg ${path.startsWith(l.href) ? "text-fg" : "text-fg-2"}`}>
                {l.label}
              </Link>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 md:hidden">
            <XLink className="grid" />
            <NetworkSwitch className="flex" />
          </div>
        </nav>
      )}
    </header>
  );
}

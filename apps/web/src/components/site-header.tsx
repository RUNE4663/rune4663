"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { useState } from "react";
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
  { href: "/developers", label: "API" },
];

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const overHero = path === "/";
  return (
    <header className={`${overHero ? "absolute inset-x-0 max-lg:bg-bg/80 max-lg:backdrop-blur" : "sticky border-b border-line bg-bg/90 backdrop-blur"} top-0 z-40`}>
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-6 px-5 md:px-8">
        <Link href="/" className="flex items-center gap-2" aria-label="RUNE4663 home">
          <Image src="/rune-logo.png" alt="" width={28} height={28} className="rounded-[6px]" priority />
          <span className="text-[17px] font-semibold tracking-tight">RUNE4663</span>
        </Link>
        <nav className={`hidden items-center gap-1 lg:flex ${overHero ? "rounded-[12px] border border-line bg-surface/75 p-1 backdrop-blur" : ""}`} aria-label="Main">
          {LINKS.map((l) => {
            const active = path === l.href || path.startsWith(l.href + "/");
            return (
              <Link key={l.href} href={l.href} className={`rounded-[8px] px-3 py-2 text-[14px] transition-colors duration-150 ${active ? "bg-raised text-fg" : "text-fg-2 hover:text-fg"}`}>
                {l.label}
              </Link>
            );
          })}
        </nav>
        <div className={`ml-auto flex items-center gap-2 ${overHero ? "lg:rounded-[12px] lg:border lg:border-line lg:bg-surface/75 lg:p-1 lg:pl-3 lg:backdrop-blur" : ""}`}>
          {network.key !== "mainnet" && <span className="hidden font-mono text-[12px] text-fg-3 sm:inline">{network.key === "local" ? "Local" : "Testnet"} · {network.chainId}</span>}
          <ThemeToggle />
          <WalletButton />
          <button type="button" className="grid size-9 place-items-center rounded-[10px] text-fg-2 hover:bg-raised lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? <X size={18} strokeWidth={1.5} /> : <Menu size={18} strokeWidth={1.5} />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="border-t border-line bg-bg px-5 pb-4 lg:hidden" aria-label="Mobile">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="flex h-11 items-center border-b border-line text-[15px] text-fg-2 last:border-0">
              {l.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}

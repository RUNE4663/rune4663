"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { shortAddr } from "@/lib/format";

export function WalletButton({ size = "sm" }: { size?: "sm" | "lg" }) {
  const h = size === "lg" ? "h-12 px-5 text-[15px] rounded-[10px]" : "h-10 px-4 text-[14px] rounded-full";
  return (
    <ConnectButton.Custom>
      {({ account, chain, openConnectModal, openAccountModal, openChainModal, mounted }) => {
        const ready = mounted;
        if (!ready) return <span className={`${h} inline-block w-32 bg-surface/70`} aria-hidden />;
        if (!account)
          return (
            <button type="button" onClick={openConnectModal} className={`${h} whitespace-nowrap bg-accent font-medium text-on-accent transition-[transform,background-color,box-shadow] duration-150 ease-out hover:-translate-y-px hover:bg-accent/90 hover:shadow-[var(--shadow)] active:scale-[0.97]`}>
              <span className="sm:hidden">Connect</span><span className="hidden sm:inline">Connect wallet</span>
            </button>
          );
        if (chain?.unsupported)
          return (
            <button type="button" onClick={openChainModal} className={`${h} bg-neg/15 font-medium text-neg transition-colors hover:bg-neg/20`}>
              Switch to Robinhood Chain
            </button>
          );
        return (
          <button type="button" onClick={openAccountModal} className={`${h} inline-flex items-center gap-2 border border-line bg-surface/70 backdrop-blur-xl font-mono text-[13px] text-fg transition-colors duration-150 hover:bg-raised`}>
            <span className="size-2 rounded-full bg-pos" aria-hidden />
            {shortAddr(account.address)}
          </button>
        );
      }}
    </ConnectButton.Custom>
  );
}

"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { shortAddr } from "@/lib/format";

export function WalletButton({ size = "sm" }: { size?: "sm" | "lg" }) {
  const h = size === "lg" ? "h-12 px-5 text-[15px]" : "h-9 px-4 text-[14px]";
  return (
    <ConnectButton.Custom>
      {({ account, chain, openConnectModal, openAccountModal, openChainModal, mounted }) => {
        const ready = mounted;
        if (!ready) return <span className={`${h} inline-block w-32 rounded-[10px] bg-raised`} aria-hidden />;
        if (!account)
          return (
            <button type="button" onClick={openConnectModal} className={`${h} whitespace-nowrap rounded-[10px] bg-fg font-medium text-bg transition-[transform,background-color] duration-150 ease-out hover:bg-fg/90 active:scale-[0.97]`}>
              <span className="sm:hidden">Connect</span><span className="hidden sm:inline">Connect wallet</span>
            </button>
          );
        if (chain?.unsupported)
          return (
            <button type="button" onClick={openChainModal} className={`${h} rounded-[10px] bg-neg/15 font-medium text-neg transition-colors hover:bg-neg/20`}>
              Switch to Robinhood Chain
            </button>
          );
        return (
          <button type="button" onClick={openAccountModal} className={`${h} inline-flex items-center gap-2 rounded-[10px] border border-line bg-surface font-mono text-[13px] text-fg transition-colors duration-150 hover:bg-raised`}>
            <span className="size-2 rounded-full bg-pos" aria-hidden />
            {shortAddr(account.address)}
          </button>
        );
      }}
    </ConnectButton.Custom>
  );
}

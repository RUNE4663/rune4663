"use client";

import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import { coinbaseWallet, injectedWallet, metaMaskWallet, rabbyWallet, walletConnectWallet } from "@rainbow-me/rainbowkit/wallets";
import { createConfig, http } from "wagmi";
import { robinhood } from "./chain";

const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID ?? "";

// WalletConnect-based wallets need a project id; without one the list stays on browser wallets.
const wallets = projectId
  ? [injectedWallet, metaMaskWallet, rabbyWallet, coinbaseWallet, walletConnectWallet]
  : [injectedWallet, rabbyWallet, coinbaseWallet];

const connectors = connectorsForWallets([{ groupName: "Wallets", wallets }], { appName: "RUNE4663", projectId: projectId || "rune4663-local" });

// Browser traffic goes through /api/rpc so the upstream endpoint can change without a rebuild.
export const wagmiConfig = createConfig({
  chains: [robinhood],
  connectors,
  transports: { [robinhood.id]: http(typeof window === "undefined" ? robinhood.rpcUrls.default.http[0] : "/api/rpc") },
  ssr: true,
});

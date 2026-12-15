"use client";

import { RainbowKitProvider, darkTheme, lightTheme } from "@rainbow-me/rainbowkit";

type ThemeVars = ReturnType<typeof darkTheme>;
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { WagmiProvider } from "wagmi";
import { wagmiConfig } from "@/lib/wagmi";
import "@rainbow-me/rainbowkit/styles.css";

function brand(base: ThemeVars, dark: boolean): ThemeVars {
  return {
    ...base,
    colors: {
      ...base.colors,
      accentColor: dark ? "#f59b2f" : "#ec8a24",
      accentColorForeground: "#1e1207",
      modalBackground: dark ? "#1a1410" : "#fffaf3",
      modalBorder: dark ? "rgba(241,231,218,0.08)" : "rgba(42,26,12,0.1)",
      modalText: dark ? "#f2e8db" : "#23160b",
      modalTextSecondary: dark ? "#b6a593" : "#5c4633",
      profileForeground: dark ? "#1a1410" : "#fffaf3",
      closeButtonBackground: dark ? "#261d16" : "#f0e4d2",
      closeButton: dark ? "#b6a593" : "#5c4633",
      actionButtonSecondaryBackground: dark ? "#261d16" : "#f0e4d2",
      generalBorder: dark ? "rgba(241,231,218,0.08)" : "rgba(42,26,12,0.1)",
      menuItemBackground: dark ? "#261d16" : "#f0e4d2",
      modalBackdrop: "rgba(18,13,10,0.55)",
    },
    fonts: { body: "var(--font-bricolage), system-ui, sans-serif" },
    radii: { ...base.radii, actionButton: "10px", connectButton: "10px", menuButton: "10px", modal: "16px", modalMobile: "16px" },
    shadows: { ...base.shadows, connectButton: "none", dialog: "0 24px 48px rgba(0,0,0,0.28)", profileDetailsAction: "none", selectedOption: "none", selectedWallet: "none", walletLogo: "none" },
  };
}

export function useDarkMode() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    setDark(el.classList.contains("dark"));
    const obs = new MutationObserver(() => setDark(el.classList.contains("dark")));
    obs.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false } } }));
  const dark = useDarkMode();
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={client}>
        <RainbowKitProvider theme={dark ? brand(darkTheme(), true) : brand(lightTheme(), false)} modalSize="compact">
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

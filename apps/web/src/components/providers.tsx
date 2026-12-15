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
      accentColor: dark ? "#f59b2f" : "#1f0e04",
      accentColorForeground: dark ? "#1e1207" : "#ffe4c2",
      modalBackground: dark ? "#1c1a22" : "#fadcbc",
      modalBorder: dark ? "rgba(255,228,200,0.08)" : "rgba(70,24,0,0.16)",
      modalText: dark ? "#f2e8db" : "#1a0b02",
      modalTextSecondary: dark ? "#b9ab9c" : "#3a1a06",
      profileForeground: dark ? "#1c1a22" : "#fadcbc",
      closeButtonBackground: dark ? "#27242d" : "#f4caa0",
      closeButton: dark ? "#b9ab9c" : "#3a1a06",
      actionButtonSecondaryBackground: dark ? "#27242d" : "#f4caa0",
      generalBorder: dark ? "rgba(255,228,200,0.08)" : "rgba(70,24,0,0.16)",
      menuItemBackground: dark ? "#27242d" : "#f4caa0",
      modalBackdrop: "rgba(20,19,26,0.55)",
    },
    fonts: { body: "var(--font-inter-tight), system-ui, sans-serif" },
    radii: { ...base.radii, actionButton: "999px", connectButton: "999px", menuButton: "999px", modal: "16px", modalMobile: "16px" },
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

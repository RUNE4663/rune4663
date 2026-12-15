import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, JetBrains_Mono, Noto_Sans_Runic } from "next/font/google";
import { network } from "@/config/networks";
import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-bricolage", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", display: "swap" });
const runic = Noto_Sans_Runic({ subsets: ["runic"], weight: "400", variable: "--font-runic", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(network.siteUrl),
  title: { default: "RUNE4663 · Bitcoin Runes on Robinhood Chain", template: "%s · RUNE4663" },
  description: "Launch Bitcoin Runes with ETH on Robinhood Chain. 0% platform fees. Every lifecycle step leaves a public receipt.",
  openGraph: { title: "ᚱᚢᚾᛖ 4663", description: "Bitcoin Runes. Building on Robinhood Chain. Launch with ETH. 0% platform fees.", images: ["/artwork-dark.jpg"] },
  twitter: { card: "summary_large_image", site: "@rune4663" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ec6e15" },
    { media: "(prefers-color-scheme: dark)", color: "#14131a" },
  ],
};

// Runs before paint so the stored theme never flashes; light is the default.
const themeScript = `try{if(localStorage.getItem("rune4663-theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${jetbrains.variable} ${runic.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh bg-bg text-fg">
        <Providers>
          <SiteHeader />
          {children}
        </Providers>
      </body>
    </html>
  );
}

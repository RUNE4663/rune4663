import type { Metadata, Viewport } from "next";
import { Inter_Tight, JetBrains_Mono, Noto_Sans_Runic } from "next/font/google";
import { network } from "@/config/networks";
import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/site-header";
import { Interactions } from "@/components/fx/interactions";
import "./globals.css";

const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", display: "swap" });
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
// Every arrival on the landing page opens on the lava gate, except for crawlers and automated browsers
// (Larpcheck, search bots, link previews), which land straight on the page; ?intro forces it.
const splashScript = `try{var l=location,d=document.documentElement;if(navigator.webdriver||/bot|crawl|spider|slurp|headless|lighthouse|larpcheck|preview|scan|python|curl|wget/i.test(navigator.userAgent))d.setAttribute("data-agent","bot");if(l.pathname==="/"&&(l.search.indexOf("intro")>-1||!d.hasAttribute("data-agent"))&&window.WebGL2RenderingContext&&!matchMedia("(prefers-reduced-motion: reduce)").matches)d.classList.add("splash")}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${interTight.variable} ${jetbrains.variable} ${runic.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + splashScript }} />
      </head>
      <body className="min-h-dvh text-fg">
        <Providers>
          <SiteHeader />
          {children}
          <Interactions />
        </Providers>
      </body>
    </html>
  );
}

import { Hero } from "@/components/landing/hero";
import { BringRune, Charter, Closing, HappeningNow, HowItWorks, Journey, ProofStrip, TopRunes } from "@/components/landing/sections";
import { Splash } from "@/components/fx/splash-gate";
import { getLifecycleFeed, getStats, getTrades, listMarkets } from "@/server/queries";
import { tokenCa } from "@/server/token-ca";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [stats, markets, trades, steps, ca] = await Promise.all([
    getStats().catch(() => null),
    listMarkets().catch(() => []),
    getTrades(null, 14).catch(() => []),
    getLifecycleFeed(14).catch(() => []),
    tokenCa(),
  ]);
  return (
    <main>
      <Hero ca={ca}>
        <ProofStrip stats={stats} />
      </Hero>
      <TopRunes markets={markets} />
      <HappeningNow trades={trades} steps={steps} />
      <HowItWorks sample={markets[0] ?? null} />
      <Journey />
      <Charter />
      <BringRune />
      <Closing />
      <Splash />
    </main>
  );
}

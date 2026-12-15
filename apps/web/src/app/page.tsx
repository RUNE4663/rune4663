import { Hero } from "@/components/landing/hero";
import { CtaFooter, LaunchSection, ProtocolSection, RoadmapSection, StatStrip } from "@/components/landing/sections";
import { getStats } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function Home() {
  const stats = await getStats().catch(() => null);
  return (
    <main>
      <Hero>
        <StatStrip stats={stats} />
      </Hero>
      <LaunchSection />
      <ProtocolSection />
      <RoadmapSection />
      <CtaFooter />
    </main>
  );
}

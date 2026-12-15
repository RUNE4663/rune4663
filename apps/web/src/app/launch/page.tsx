import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHead, Shell } from "@/components/ui";
import { LaunchFlow } from "./launch-flow";

export const metadata: Metadata = { title: "Launch a Rune" };

export default function LaunchPage() {
  return (
    <Shell>
      <PageHead kicker="Launch" title="From runestone to open market in four moves">
        Launch with ETH. One quote pays the Bitcoin etch, the relayer carves the runestone, and your Draft anchors itself. Already run ord or UniSat? Etch it yourself. 0% platform fees either way.
      </PageHead>
      <Suspense>
        <LaunchFlow />
      </Suspense>
    </Shell>
  );
}

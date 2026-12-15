import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHead, Shell } from "@/components/ui";
import { LaunchFlow } from "./launch-flow";

export const metadata: Metadata = { title: "Launch a Rune" };

export default function LaunchPage() {
  return (
    <Shell>
      <PageHead kicker="Launch" title="From runestone to open market in four moves">
        Your Bitcoin wallet etches. Your EVM wallet signs the Draft, the anchor and the launch. The tracker does the waiting.
      </PageHead>
      <Suspense>
        <LaunchFlow />
      </Suspense>
    </Shell>
  );
}

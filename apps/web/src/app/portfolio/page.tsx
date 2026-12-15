import type { Metadata } from "next";
import { PageHead, Shell } from "@/components/ui";
import { PortfolioView } from "./view";

export const metadata: Metadata = { title: "Portfolio" };
export default function PortfolioPage() {
  return (
    <Shell>
      <PageHead kicker="Portfolio" title="Everything your wallet holds, on both chains">
        Mirror balances, Native Mode ledgers, Drafts you created and returns waiting on Bitcoin, in one place.
      </PageHead>
      <PortfolioView />
    </Shell>
  );
}

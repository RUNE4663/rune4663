import type { Metadata } from "next";
import { db } from "@rune4663/db";
import { PageHead, Panel, Shell } from "@/components/ui";
import { agentLog, POLICY } from "@/server/agent";
import { AgentConsole } from "./agent-console";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Labs" };

const SIGNAL_GATES = [
  "An issuer-backed tokenized stock or RWA contract on Robinhood Chain",
  "A price oracle with a published heartbeat and deviation bound",
  "Issuer transfer rules readable on-chain for region checks",
  "A Charter field that names the reference asset and locks it",
];

export default async function Labs() {
  const [log, artifacts] = await Promise.all([agentLog(30).catch(() => []), db().artifact.findMany({ select: { id: true, runeName: true, symbol: true }, orderBy: { id: "desc" }, take: 50 }).catch(() => [])]);
  return (
    <Shell>
      <PageHead kicker="Labs" title="Agents on a leash, pairs behind a gate">
        Experiments that touch markets run under written rules. The rules are on this page, and so is every action the agent took or refused.
      </PageHead>
      <div className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-6">
          <AgentConsole artifacts={artifacts} initial={log} />
        </div>
        <aside className="space-y-4">
          <Panel title="Narrative Agent policy" meta={POLICY.name}>
            <dl className="space-y-2 font-mono text-[12px]">
              <div className="flex justify-between gap-3"><dt className="text-fg-3">Allowlist</dt><dd className="text-right">{POLICY.allowlist.join(", ")}</dd></div>
              <div className="flex justify-between"><dt className="text-fg-3">Daily budget</dt><dd>{POLICY.maxActionsPerDay} actions</dd></div>
              <div className="flex justify-between"><dt className="text-fg-3">Cooldown</dt><dd>{POLICY.cooldownSecondsPerMarket / 60} min per market</dd></div>
              <div className="flex justify-between"><dt className="text-fg-3">Spend cap</dt><dd>{POLICY.spendCapWei} wei, no wallet attached</dd></div>
            </dl>
            <p className="mt-3 text-[13px] leading-[1.6] text-fg-3">Composer: {POLICY.composer}.</p>
          </Panel>
          <Panel title="Signal Pair" meta="gated">
            <p className="text-[14px] leading-[1.6] text-fg-2">Pairs a Rune market with a tokenized stock signal. It switches on when all four gates hold on Robinhood Chain:</p>
            <ul className="mt-3 space-y-2">
              {SIGNAL_GATES.map((g) => (
                <li key={g} className="grid grid-cols-[16px_1fr] gap-2 text-[13px] leading-[1.5] text-fg-2"><span className="mt-[8px] size-1.5 rounded-full bg-fg-3" aria-hidden />{g}</li>
              ))}
            </ul>
          </Panel>
        </aside>
      </div>
    </Shell>
  );
}

"use client";

import { formatEther } from "viem";
import { useAccount } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { Btn, Panel, TxLine } from "@/components/ui";
import { C } from "@/lib/contracts";
import { fmtDuration, fmtNum, timeAgo } from "@/lib/format";
import { useTx } from "@/lib/use-tx";
import type { RoundView } from "@/server/queries";

function Claim({ round }: { round: RoundView }) {
  const { address } = useAccount();
  const { state, send } = useTx();
  const q = useQuery({
    queryKey: ["reward-proof", round.id, address],
    enabled: Boolean(address),
    queryFn: async () => {
      const r = await fetch(`/api/v1/rewards/${round.id}/${address}`);
      return r.ok ? ((await r.json()).data as { amount: string; proof: `0x${string}`[] }) : null;
    },
  });
  if (!q.data || round.closed) return null;
  return (
    <>
      <Btn variant="quiet" className="mt-3 w-full" onClick={() => send({ ...C!.rewards, functionName: "claim", args: [BigInt(round.id), BigInt(q.data!.amount), q.data!.proof] })}>
        Claim {fmtNum(Number(formatEther(BigInt(q.data.amount))), 5)} ETH
      </Btn>
      <TxLine state={state} />
    </>
  );
}

export function RewardsPanel({ rounds, rewardShareBps }: { rounds: RoundView[]; rewardShareBps: number }) {
  return (
    <Panel title="Holder rewards" meta={`${rewardShareBps / 100}% of creator fees`}>
      {rounds.length ? (
        <ul className="space-y-4">
          {rounds.map((r) => (
            <li key={r.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
              <div className="flex items-baseline justify-between font-mono text-[13px]">
                <span>Round {r.id}</span>
                <span className="tnum">{fmtNum(Number(formatEther(BigInt(r.total))), 5)} ETH · {r.holders} holders</span>
              </div>
              <p className="mt-1 font-mono text-[11px] text-fg-3">held ≥ {fmtDuration(r.minHoldSeconds)} · cap {fmtNum(Number(formatEther(BigInt(r.capPerHolder))), 4)} ETH · posted {timeAgo(r.postedAt)}{r.closed ? " · closed" : ""}</p>
              <Claim round={r} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="font-mono text-[12px] leading-[1.7] text-fg-3">The reward share of each fee accrues on the curve. sweepRewards moves it to RuneRewardRounds and the next round pays holders by hold time, with a per-wallet cap.</p>
      )}
    </Panel>
  );
}

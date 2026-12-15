"use client";

import { useAccount } from "wagmi";
import { Btn, TxLine } from "@/components/ui";
import { C } from "@/lib/contracts";
import { useTx } from "@/lib/use-tx";

export function CreatorActions({ artifactId, creator }: { artifactId: number; creator: string }) {
  const { address } = useAccount();
  const claim = useTx();
  const sweep = useTx();
  const id = BigInt(artifactId);
  return (
    <div className="grid gap-2">
      {address?.toLowerCase() === creator ? (
        <div>
          <Btn variant="quiet" className="w-full" onClick={() => claim.send({ ...C!.launchpad, functionName: "claimCreatorFees", args: [id] })}>Claim creator fees</Btn>
          <TxLine state={claim.state} />
        </div>
      ) : null}
      <div>
        <Btn variant="quiet" className="w-full" disabled={!address} onClick={() => sweep.send({ ...C!.launchpad, functionName: "sweepRewards", args: [id] })}>Sweep rewards to pool</Btn>
        <TxLine state={sweep.state} />
      </div>
    </div>
  );
}

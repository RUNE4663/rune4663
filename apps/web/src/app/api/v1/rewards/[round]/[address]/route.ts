import { isAddress } from "viem";
import { getRewardProof } from "@/server/queries";
import { fail, intParam, ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ round: string; address: string }> }) {
  const { round, address } = await params;
  const id = intParam(round);
  if (id == null || !isAddress(address)) return fail(400, "invalid", "Round id and address required");
  const p = await getRewardProof(id, address);
  return p ? ok(p, 60) : fail(404, "not_in_round", "This wallet is not in the round");
}

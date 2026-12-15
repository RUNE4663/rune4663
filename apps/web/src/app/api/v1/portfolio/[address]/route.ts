import { isAddress } from "viem";
import { getPortfolio } from "@/server/queries";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAddress(address)) return fail(400, "bad_address", "Not an EVM address");
  return ok(await getPortfolio(address));
}

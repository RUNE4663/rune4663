import { vaultOverview } from "@/server/vault";
import { ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET() {
  return ok(await vaultOverview(), 10);
}

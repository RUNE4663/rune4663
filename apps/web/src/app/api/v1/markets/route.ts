import { listMarkets } from "@/server/queries";
import { ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET() {
  return ok(await listMarkets(), 5);
}

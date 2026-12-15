import { contractRegistry } from "@/server/registry";
import { ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET() {
  return ok(await contractRegistry(), 300);
}

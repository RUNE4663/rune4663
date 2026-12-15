import { getHolders } from "@/server/queries";
import { fail, intParam, ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = intParam((await params).id);
  if (id == null) return fail(400, "bad_id", "Market id must be a positive integer");
  return ok(await getHolders(id, 100), 5);
}

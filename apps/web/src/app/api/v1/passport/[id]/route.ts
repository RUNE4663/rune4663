import { getPassport } from "@/server/queries";
import { fail, intParam, ok } from "@/server/http";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = intParam((await params).id);
  if (id == null) return fail(400, "bad_id", "Artifact id must be a positive integer");
  const p = await getPassport(id);
  return p ? ok(p, 5) : fail(404, "not_found", "No artifact with this id");
}

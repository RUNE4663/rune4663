import { db } from "@rune4663/db";
import { ok } from "@/server/http";

export const dynamic = "force-dynamic";

/** Public commitment list so any holder can rebuild the tree and prove membership locally. */
export async function GET() {
  const [leaves, roots] = await Promise.all([
    db().originPassLeaf.findMany({ orderBy: { index: "asc" }, select: { commitment: true } }),
    db().originPassRoot.findMany({ orderBy: { publishedAt: "desc" }, take: 5 }),
  ]);
  return ok({ leaves: leaves.map((l) => l.commitment), roots: roots.map((r) => ({ root: r.root, issuedCount: r.issuedCount, ruleSummary: r.ruleSummary, txHash: r.txHash, publishedAt: r.publishedAt.toISOString() })) }, 10);
}

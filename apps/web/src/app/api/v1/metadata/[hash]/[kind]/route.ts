import { db } from "@rune4663/db";
import { network } from "@/config/networks";
import { fail } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ hash: string; kind: string }> }) {
  const { hash, kind } = await params;
  if (!/^[0-9a-f]{40}$/.test(hash)) return fail(400, "bad_hash", "Metadata hash is 40 hex characters");
  const m = await db().artifactMetadata.findUnique({ where: { hash } });
  if (!m) return fail(404, "not_found", "No metadata with this hash");
  const immutable = { "Cache-Control": "public, max-age=31536000, immutable" };
  if (kind === "json") {
    const base = `${network.siteUrl}/api/v1/metadata/${hash}`;
    return Response.json({ description: m.description, website: m.website, x: m.x, telegram: m.telegram, logo: m.logo ? `${base}/logo` : null, banner: m.banner ? `${base}/banner` : null }, { headers: immutable });
  }
  const bytes = kind === "logo" ? m.logo : kind === "banner" ? m.banner : null;
  const type = kind === "logo" ? m.logoType : m.bannerType;
  if (!bytes || !type) return fail(404, "not_found", "No image of this kind");
  return new Response(Buffer.from(bytes), { headers: { ...immutable, "Content-Type": type, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
}

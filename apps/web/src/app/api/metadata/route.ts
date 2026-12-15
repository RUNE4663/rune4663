import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "@rune4663/db";
import { network } from "@/config/networks";
import { allow, clientIp } from "@/server/ratelimit";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";

const fields = z.object({
  description: z.string().trim().min(1).max(600),
  website: z.union([z.literal(""), z.string().url().max(200).refine((u) => u.startsWith("https://"), "Website must use https")]),
  x: z.union([z.literal(""), z.string().regex(/^@?[A-Za-z0-9_]{1,15}$/, "X handle: letters, digits, underscore")]),
  telegram: z.union([z.literal(""), z.string().regex(/^@?[A-Za-z0-9_]{5,32}$/, "Telegram handle: 5-32 letters, digits, underscore")]),
});

// Raster formats only, detected from magic bytes; SVG is refused because it can carry script.
function sniff(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  return null;
}

async function image(form: FormData, key: string, max: number) {
  const f = form.get(key);
  if (!(f instanceof File) || f.size === 0) return { bytes: null, type: null };
  if (f.size > max) throw new Error(`${key} must be under ${Math.round(max / 1024)} KB`);
  const bytes = new Uint8Array(await f.arrayBuffer());
  const type = sniff(bytes);
  if (!type) throw new Error(`${key} must be PNG, JPEG, GIF or WebP`);
  return { bytes, type };
}

/** Stores creator metadata off-chain and returns a content-addressed URI for createDraft. */
export async function POST(req: Request) {
  if (!allow(`meta:${clientIp(req)}`, 10)) return fail(429, "rate_limited", "Too many uploads, try again in a minute");
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "bad_form", "Expected multipart form data");
  }
  const parsed = fields.safeParse(Object.fromEntries(["description", "website", "x", "telegram"].map((k) => [k, String(form.get(k) ?? "")])));
  if (!parsed.success) return fail(400, "invalid", parsed.error.issues.map((i) => i.message).join("; "));
  let logo, banner;
  try {
    logo = await image(form, "logo", 300 * 1024);
    banner = await image(form, "banner", 700 * 1024);
  } catch (e) {
    return fail(400, "bad_image", e instanceof Error ? e.message : "Invalid image");
  }
  const v = parsed.data;
  const h = createHash("sha256").update(JSON.stringify(v));
  if (logo.bytes) h.update(logo.bytes);
  if (banner.bytes) h.update(banner.bytes);
  const hash = h.digest("hex").slice(0, 40);
  await db().artifactMetadata.upsert({
    where: { hash },
    create: { hash, description: v.description, website: v.website || null, x: v.x.replace(/^@/, "") || null, telegram: v.telegram.replace(/^@/, "") || null, logo: logo.bytes, logoType: logo.type, banner: banner.bytes, bannerType: banner.type },
    update: {},
  });
  return ok({ hash, uri: `${network.siteUrl}/api/v1/metadata/${hash}/json` });
}

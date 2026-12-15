import { keccak256, toHex, type Hex } from "viem";
import { db } from "@rune4663/db";
import { runeEditionsAbi } from "@rune4663/contracts/abi";
import { network } from "@/config/networks";
import { editionSvg } from "@/lib/editions";
import { publicClient } from "@/server/chain";
import { fail, intParam } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ tokenId: string }> }) {
  const raw = (await params).tokenId;
  // A fixed sample stone for the empty gallery state.
  if (raw === "preview") return new Response(editionSvg(keccak256(toHex("RUNE4663")), 1, "RUNE"), { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
  const id = intParam(raw);
  const addr = network.deployment?.contracts.editions.proxy;
  if (id == null || !addr) return fail(404, "not_found", "Unknown edition");
  const e = await db().edition.findUnique({ where: { tokenId: id } });
  if (!e) return fail(404, "not_found", "Unknown edition");
  const a = await db().artifact.findUniqueOrThrow({ where: { id: e.artifactId } });
  const seed = (await publicClient().readContract({ address: addr, abi: runeEditionsAbi, functionName: "seedOf", args: [BigInt(id)] })) as Hex;
  const resolved = BigInt(seed) !== 0n;
  return new Response(editionSvg(resolved ? seed : null, e.serial, a.symbol), {
    headers: { "Content-Type": "image/svg+xml", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "Cache-Control": resolved ? "public, max-age=86400" : "no-store" },
  });
}

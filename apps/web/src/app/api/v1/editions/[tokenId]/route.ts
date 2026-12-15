import type { Hex } from "viem";
import { db } from "@rune4663/db";
import { runeEditionsAbi } from "@rune4663/contracts/abi";
import { network } from "@/config/networks";
import { traitsFromSeed } from "@/lib/editions";
import { publicClient } from "@/server/chain";
import { fail, intParam } from "@/server/http";

export const dynamic = "force-dynamic";

/** ERC-721 metadata; traits resolve once the seed Bitcoin block is posted on-chain. */
export async function GET(_: Request, { params }: { params: Promise<{ tokenId: string }> }) {
  const id = intParam((await params).tokenId);
  const addr = network.deployment?.contracts.editions.proxy;
  if (id == null || !addr) return fail(404, "not_found", "Unknown edition");
  const e = await db().edition.findUnique({ where: { tokenId: id } });
  if (!e) return fail(404, "not_found", "Unknown edition");
  const a = await db().artifact.findUniqueOrThrow({ where: { id: e.artifactId } });
  const seed = (await publicClient().readContract({ address: addr, abi: runeEditionsAbi, functionName: "seedOf", args: [BigInt(id)] })) as Hex;
  const resolved = BigInt(seed) !== 0n;
  const t = resolved ? traitsFromSeed(seed) : null;
  return Response.json(
    {
      name: `${a.runeName} Edition #${e.serial}`,
      description: `Burn-to-mint edition of ${a.runeName}. Traits come from Bitcoin block ${e.seedHeight}.`,
      image: `${network.siteUrl}/api/v1/editions/${id}/image`,
      attributes: t
        ? [{ trait_type: "Glyph", value: t.glyph }, { trait_type: "Stone", value: t.stone.name }, { trait_type: "Glow", value: t.glow }, { trait_type: "Cracks", value: t.cracks }, { trait_type: "Seed block", value: Number(e.seedHeight) }]
        : [{ trait_type: "Seed block", value: Number(e.seedHeight) }, { trait_type: "Status", value: "Awaiting block" }],
    },
    { headers: { "Cache-Control": resolved ? "public, max-age=86400" : "no-store" } },
  );
}

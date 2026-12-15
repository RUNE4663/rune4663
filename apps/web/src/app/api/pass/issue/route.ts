import { createHmac } from "node:crypto";
import { Verifier } from "bip322-js";
import { z } from "zod";
import { db, Prisma } from "@rune4663/db";
import { FIELD } from "@rune4663/zk/tree";
import { network } from "@/config/networks";
import { passMessage } from "@/lib/pass-message";
import { env } from "@/server/env";
import { allow, clientIp } from "@/server/ratelimit";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";
const body = z.object({
  btcAddress: z.string().regex(/^(bc1|tb1)[02-9ac-hj-np-z]{8,87}$/),
  signature: z.string().min(40).max(2000),
  commitment: z.string().regex(/^\d{1,78}$/),
});
const funded = z.object({ chain_stats: z.object({ funded_txo_count: z.number() }) });

/** Issues an Origin Pass leaf: BIP-322 proves control, the snapshot rule proves eligibility, nothing links the two afterwards. */
export async function POST(req: Request) {
  if (!allow(`pass:${clientIp(req)}`, 6)) return fail(429, "rate_limited", "Too many attempts, wait a minute");
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return fail(400, "invalid", "Send a Bitcoin address, its BIP-322 signature and the commitment");
  const { btcAddress, signature, commitment } = p.data;
  const expectedPrefix = network.bitcoinNetwork === "mainnet" ? "bc1" : "tb1";
  if (!btcAddress.startsWith(expectedPrefix)) return fail(400, "wrong_network", `Use a ${network.bitcoinNetwork === "mainnet" ? "Bitcoin mainnet" : "Signet"} address`);
  if (BigInt(commitment) === 0n || BigInt(commitment) >= FIELD) return fail(400, "bad_commitment", "Commitment is outside the field");

  let valid = false;
  try {
    valid = Verifier.verifySignature(btcAddress, passMessage(network.bitcoinNetwork, commitment), signature);
  } catch {
    valid = false;
  }
  if (!valid) return fail(401, "bad_signature", "The BIP-322 signature does not match this address and commitment");

  const res = await fetch(`${env().BITCOIN_API_URL}/address/${btcAddress}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!res?.ok) return fail(502, "bitcoin_unreachable", "Could not read the address history; try again shortly");
  if (funded.parse(await res.json()).chain_stats.funded_txo_count === 0) return fail(403, "not_eligible", "This address has no confirmed outputs yet");

  // Salted HMAC blocks a second pass for the same address without keeping the address.
  const hmac = createHmac("sha256", env().PASS_HMAC_SECRET).update(btcAddress).digest("hex");
  try {
    const leaf = await db().$transaction(async (tx) => {
      await tx.originPassIssuance.create({ data: { hmac } });
      const count = await tx.originPassLeaf.count();
      return tx.originPassLeaf.create({ data: { index: count, commitment } });
    }, { isolationLevel: "Serializable" });
    return ok({ index: leaf.index, note: "Your commitment joins the next published root, usually within 10 minutes" });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return fail(409, "already_issued", "This address or commitment already has a pass");
    throw e;
  }
}

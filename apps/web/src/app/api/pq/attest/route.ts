import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { hashTypedData, hexToBytes, isAddress, keccak256, type Address, type Hex } from "viem";
import { z } from "zod";
import { db } from "@rune4663/db";
import { runePQVaultAbi } from "@rune4663/contracts/abi";
import { network } from "@/config/networks";
import { PQ_DOMAIN, RECOVER_TYPES, WITHDRAW_TYPES } from "@/lib/pq";
import { operatorAccount, publicClient } from "@/server/chain";
import { allow, clientIp } from "@/server/ratelimit";
import { fail, ok } from "@/server/http";

export const dynamic = "force-dynamic";
const hex = z.string().regex(/^0x[0-9a-fA-F]+$/);
const addr = z.string().refine((v) => isAddress(v)).transform((v) => v as Address);
const body = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("withdraw"), owner: addr, token: addr, amount: z.string().regex(/^\d{1,40}$/), to: addr, deadline: z.number().int(), publicKey: hex, signature: hex }),
  z.object({ kind: z.literal("recover"), accountId: z.number().int().positive(), newOwner: addr, deadline: z.number().int(), publicKey: hex, signature: hex }),
]);

/**
 * Named verifier: checks the ML-DSA-65 signature over the exact EIP-712 digest the vault will check,
 * against the key whose hash the account registered, then co-signs. Every check is logged.
 */
export async function POST(req: Request) {
  if (!allow(`pq:${clientIp(req)}`, 20)) return fail(429, "rate_limited", "Too many attempts, wait a minute");
  const p = body.safeParse(await req.json().catch(() => null));
  if (!p.success) return fail(400, "invalid", "Malformed attestation request");
  const v = p.data;
  const vault = network.deployment?.contracts.pqVault.proxy;
  if (!vault) return fail(503, "not_deployed", "PQ Vault is not deployed on this network");
  if (v.deadline < Date.now() / 1000 || v.deadline > Date.now() / 1000 + 3600) return fail(400, "bad_deadline", "Deadline must fall within the next hour");

  const client = publicClient();
  const accountId = v.kind === "withdraw" ? ((await client.readContract({ address: vault, abi: runePQVaultAbi, functionName: "accountOf", args: [v.owner] })) as bigint) : BigInt(v.accountId);
  if (accountId === 0n) return fail(404, "no_account", "This wallet has no PQ Vault account");
  const acct = (await client.readContract({ address: vault, abi: runePQVaultAbi, functionName: "accounts", args: [accountId] })) as readonly [Address, Hex, Hex, bigint, Address, bigint];
  const [owner, pqKeyHash, , nonce] = acct;

  const domain = PQ_DOMAIN(network.chainId, vault);
  const typed =
    v.kind === "withdraw"
      ? { domain, types: WITHDRAW_TYPES, primaryType: "Withdraw" as const, message: { owner: v.owner, token: v.token, amount: BigInt(v.amount), to: v.to, nonce, deadline: BigInt(v.deadline), pqKeyHash } }
      : { domain, types: RECOVER_TYPES, primaryType: "Recover" as const, message: { accountId, newOwner: v.newOwner, nonce, deadline: BigInt(v.deadline), pqKeyHash } };
  const digest = hashTypedData(typed as Parameters<typeof hashTypedData>[0]);

  let verified = false;
  let reason = "";
  if (keccak256(v.publicKey as Hex) !== pqKeyHash) reason = "public key does not match the registered key hash";
  else {
    try {
      verified = ml_dsa65.verify(hexToBytes(v.signature as Hex), hexToBytes(digest), hexToBytes(v.publicKey as Hex));
      reason = verified ? "ML-DSA-65 signature valid" : "ML-DSA-65 signature invalid";
    } catch {
      reason = "ML-DSA-65 signature malformed";
    }
  }
  await db().pqAttestation.create({ data: { kind: v.kind, owner: owner.toLowerCase(), messageHash: digest, verified, reason } });
  if (!verified) return fail(401, "pq_rejected", reason);

  const attestation = await operatorAccount().signTypedData(typed as Parameters<ReturnType<typeof operatorAccount>["signTypedData"]>[0]);
  return ok({ attestation, digest, nonce: nonce.toString() });
}

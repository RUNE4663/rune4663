import "server-only";
import { z } from "zod";
import { network } from "@/config/networks";

export const CONTRACT_INFO = [
  { key: "registry", name: "RuneOriginRegistry", role: "Origin Passport records, Artifact States, ETH relay escrow", version: "V1" },
  { key: "launchpad", name: "RuneLaunchpad", role: "ETH bonding curves, Market Charter, anti-snipe window, Native Mode ledger", version: "V1" },
  { key: "tokenImpl", name: "RuneMirrorToken", role: "Fixed-supply mirror implementation, cloned per market", version: "V1" },
  { key: "pass", name: "RuneOriginPass", role: "Snapshot roots and nullifiers for Origin Pass", version: "V2" },
  { key: "verifier", name: "RuneOriginPassVerifier", role: "Groth16 verifier for the Origin Pass circuit", version: "V2" },
  { key: "batch", name: "RuneBlindBatch", role: "Sealed commitments, one clearing price, refunds and claims", version: "V2" },
  { key: "vault", name: "RuneMirrorVault", role: "Mirror deposits, burn-on-return, reserve attestations", version: "V2" },
  { key: "rewards", name: "RuneRewardRounds", role: "Holder reward pools paid in Merkle rounds", version: "V2" },
  { key: "pqVault", name: "RunePQVault", role: "ML-DSA-authorized withdrawals and ML-KEM recovery", version: "V3" },
  { key: "editions", name: "RuneEditions", role: "Burn-to-mint editions and a 0% fee listing book", version: "V3" },
] as const;

const sc = z.object({ is_verified: z.boolean().nullable().optional(), name: z.string().nullable().optional() }).passthrough();
const cache = new Map<string, { at: number; verified: boolean }>();

async function verified(address: string): Promise<boolean> {
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < 600_000) return hit.verified;
  try {
    const res = await fetch(`${network.explorer}/api/v2/smart-contracts/${address}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    const v = res.ok ? Boolean(sc.parse(await res.json()).is_verified) : false;
    cache.set(address, { at: Date.now(), verified: v });
    return v;
  } catch {
    return hit?.verified ?? false;
  }
}

export async function contractRegistry() {
  const d = network.deployment;
  if (!d) return [];
  return Promise.all(
    CONTRACT_INFO.map(async (c) => {
      const entry = d.contracts[c.key] as { proxy?: string; implementation?: string; address?: string };
      const address = entry.proxy ?? entry.address!;
      const [proxyVerified, implVerified] = await Promise.all([verified(address), entry.implementation ? verified(entry.implementation) : Promise.resolve(true)]);
      return { ...c, address, implementation: entry.implementation ?? null, kind: entry.proxy ? "UUPS proxy" : c.key === "tokenImpl" ? "Clone source" : "Immutable", verified: proxyVerified && implVerified, network: network.chainName, chainId: network.chainId };
    }),
  );
}

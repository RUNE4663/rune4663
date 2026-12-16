import "server-only";
import { z } from "zod";
import { network } from "@/config/networks";

export const CONTRACT_INFO = [
  { key: "registry", name: "RuneOriginRegistry", role: "Origin Passport records, Artifact States, receipt chain", version: "V1" },
  { key: "launchpad", name: "RuneLaunchpad", role: "ETH bonding curves, Market Charter, anti-snipe window, Native Mode ledger", version: "V1" },
  { key: "tokenImpl", name: "RuneMirrorToken", role: "Fixed-supply mirror implementation, cloned per market", version: "V1" },
  { key: "pass", name: "RuneOriginPass", role: "Snapshot roots and nullifiers for Origin Pass", version: "V2" },
  { key: "verifier", name: "RuneOriginPassVerifier", role: "Groth16 verifier for the Origin Pass circuit", version: "V2" },
  { key: "batch", name: "RuneBlindBatch", role: "Sealed commitments, one clearing price, refunds and claims", version: "V2" },
  { key: "vault", name: "RuneMirrorVault", role: "Mirror deposits, burn-on-return, reserve attestations", version: "V2" },
  { key: "rewards", name: "RuneRewardRounds", role: "Holder reward pools paid in Merkle rounds", version: "V2" },
  { key: "pqVault", name: "RunePQVault", role: "ML-DSA-authorized withdrawals and ML-KEM recovery", version: "V3" },
  { key: "editions", name: "RuneEditions", role: "Burn-to-mint editions and a 0% fee listing book", version: "V3" },
  { key: "timelock", name: "RuneUpgradeTimelock", role: "Holds admin and upgrade rights on every proxy; each change waits 24 h in public", version: "V3" },
] as const;

const sc = z.object({ is_verified: z.boolean().nullable().optional(), name: z.string().nullable().optional() }).passthrough();
const cache = new Map<string, { at: number; verified: boolean }>();

const sourcifyMatch = z.object({ match: z.string().nullable().optional() }).passthrough();

async function explorerVerified(address: string): Promise<boolean> {
  try {
    const res = await fetch(`${network.explorer}/api/v2/smart-contracts/${address}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    return res.ok && Boolean(sc.parse(await res.json()).is_verified);
  } catch {
    return false;
  }
}

// Mainnet Blockscout's API sits behind a Cloudflare challenge; Sourcify holds the same proofs and Blockscout imports from it.
async function sourcifyVerified(address: string): Promise<boolean> {
  try {
    const res = await fetch(`https://sourcify.dev/server/v2/contract/${network.chainId}/${address}`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    return res.ok && Boolean(sourcifyMatch.parse(await res.json()).match);
  } catch {
    return false;
  }
}

async function verified(address: string): Promise<boolean> {
  const hit = cache.get(address);
  if (hit && Date.now() - hit.at < 600_000) return hit.verified;
  const v = (await explorerVerified(address)) || (await sourcifyVerified(address));
  // A network blip keeps the last good answer instead of flipping the badge.
  if (!v && hit?.verified) return true;
  cache.set(address, { at: Date.now(), verified: v });
  return v;
}

export async function contractRegistry() {
  const d = network.deployment;
  if (!d) return [];
  return Promise.all(
    CONTRACT_INFO.filter((c) => d.contracts[c.key]).map(async (c) => {
      const entry = d.contracts[c.key] as { proxy?: string; implementation?: string; address?: string };
      const address = entry.proxy ?? entry.address!;
      const [proxyVerified, implVerified] = await Promise.all([verified(address), entry.implementation ? verified(entry.implementation) : Promise.resolve(true)]);
      return { ...c, address, implementation: entry.implementation ?? null, kind: entry.proxy ? "UUPS proxy" : c.key === "tokenImpl" ? "Clone source" : "Immutable", verified: proxyVerified && implVerified, network: network.chainName, chainId: network.chainId };
    }),
  );
}

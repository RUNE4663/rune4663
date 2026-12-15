import { readFileSync } from "node:fs";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  RPC_URL: z.string().url(),
  NETWORK: z.enum(["testnet", "mainnet", "local"]),
  OPERATOR_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  BITCOIN_API_URL: z.string().url(),
  POLL_MS: z.coerce.number().int().min(500).default(3000),
  CHUNK_BLOCKS: z.coerce.number().int().min(100).default(20000),
  WORKERS: z.enum(["on", "off"]).default("on"),
  // Bitcoin key of the ETH-funded etch relayer (WIF for the active Bitcoin network). Unset: the relayer stays off.
  BTC_RELAY_WIF: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{51,52}$/).optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("indexer: invalid environment:", parsed.error.issues.map((i) => i.path.join(".")).join(", "));
  process.exit(1);
}
export const env = parsed.data;

const addr = z.string().regex(/^0x[0-9a-fA-F]{40}$/).transform((v) => v.toLowerCase() as `0x${string}`);
const proxy = z.object({ proxy: addr });
export const deployment = z
  .object({
    chainId: z.number(),
    startBlock: z.number(),
    contracts: z.object({ registry: proxy, launchpad: proxy, pass: proxy, batch: proxy, vault: proxy, rewards: proxy, pqVault: proxy, editions: proxy }),
  })
  .parse(
    JSON.parse(
      // Bundled releases ship the deployment file next to the bundle and point DEPLOYMENT_FILE at it.
      readFileSync(process.env.DEPLOYMENT_FILE ?? new URL(`../../../packages/contracts/deployments/${{ mainnet: "rhMainnet", testnet: "rhTestnet", local: "localhost" }[env.NETWORK]}.json`, import.meta.url), "utf8"),
    ),
  );

export const CHAIN_ID = { mainnet: 4663, testnet: 46630, local: 31337 }[env.NETWORK];
// Must match bitcoinConfirmations in apps/web/src/config/networks.ts.
export const BTC_CONFIRMATIONS = env.NETWORK === "mainnet" ? 6 : 1;
if (deployment.chainId !== CHAIN_ID) throw new Error(`deployment chain ${deployment.chainId} does not match NETWORK=${env.NETWORK}`);

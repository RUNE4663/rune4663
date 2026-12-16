import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  RPC_URL: z.string().url(),
  OPERATOR_PRIVATE_KEY: z.string().regex(/^0x[0-9a-fA-F]{64}$/, "OPERATOR_PRIVATE_KEY must be a 32-byte hex key"),
  PASS_HMAC_SECRET: z.string().min(32),
  BITCOIN_API_URL: z.string().url(),
  BTC_RELAY_ADDRESS: z.string().regex(/^(bc|tb)1p[0-9a-z]{58}$/).optional(), // public taproot address of the indexer relayer
});

export type ServerEnv = z.infer<typeof schema>;
let cached: ServerEnv | null = null;

/** Parsed once; throws with every missing variable named so a bad deploy fails at boot. */
export function env(): ServerEnv {
  if (cached) return cached;
  const r = schema.safeParse(process.env);
  if (!r.success) throw new Error("Invalid server environment: " + r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "));
  cached = r.data;
  return cached;
}

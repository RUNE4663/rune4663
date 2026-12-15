import "server-only";
import { z } from "zod";

const schema = z.object({ ethereum: z.object({ btc: z.number().positive(), usd: z.number().positive() }) });
let cache: { at: number; ethBtc: number; ethUsd: number } | null = null;

/** ETH→BTC rate for the optional satoshi display; null when the source is unreachable. */
export async function ethRates() {
  if (cache && Date.now() - cache.at < 300_000) return cache;
  try {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=btc,usd", { signal: AbortSignal.timeout(5000), cache: "no-store" });
    const p = schema.parse(await res.json());
    cache = { at: Date.now(), ethBtc: p.ethereum.btc, ethUsd: p.ethereum.usd };
    return cache;
  } catch {
    return cache;
  }
}

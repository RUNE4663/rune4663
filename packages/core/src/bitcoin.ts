import { isRunestone, tryDecodeRunestone } from "@magiceden-oss/runestone-lib";
import { z } from "zod";

const txSchema = z.object({
  txid: z.string(),
  status: z.object({ confirmed: z.boolean(), block_height: z.number().optional(), block_hash: z.string().optional() }),
  vout: z.array(z.object({ scriptpubkey: z.string(), value: z.number() })),
});

export const TXID = /^[0-9a-f]{64}$/;

let base = "https://mempool.space/signet/api";
let networkLabel = "Signet";

/** Call once at startup with the Esplora-compatible API for the active Bitcoin network. */
export function configureBitcoin(apiUrl: string, label: string) {
  base = apiUrl.replace(/\/$/, "");
  networkLabel = label;
}

/** Esplora call for the relayer: parsed JSON, or the raw text body (txids, heights); throws on non-2xx. */
export async function esplora<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${base}${path}`, { cache: "no-store", signal: AbortSignal.timeout(15_000), ...init });
  const body = await res.text();
  if (!res.ok) throw new Error(`bitcoin api ${res.status}: ${body.slice(0, 160)}`);
  return (body.startsWith("{") || body.startsWith("[") ? JSON.parse(body) : body) as T;
}

async function api(path: string): Promise<Response> {
  const res = await fetch(`${base}${path}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  return res;
}

export async function tipHeight(): Promise<number> {
  const res = await api("/blocks/tip/height");
  if (!res.ok) throw new Error(`bitcoin api ${res.status}`);
  return z.coerce.number().int().positive().parse(await res.text());
}

export async function blockHash(height: number): Promise<string> {
  const res = await api(`/block-height/${height}`);
  if (!res.ok) throw new Error(`bitcoin api ${res.status}`);
  return z.string().regex(TXID).parse((await res.text()).trim());
}

export interface EtchCheck {
  found: boolean;
  confirmations: number;
  blockHeight: number | null;
  runeId: { block: number; tx: number } | null;
  runestoneName: string | null;
  divisibility: number | null;
  supply: string | null;
  symbol: string | null;
  matches: boolean;
  detail: string;
}

/** Looks up a reveal tx and decodes its runestone; `matches` only when name, divisibility and supply agree. */
export async function checkEtching(txid: string, expected?: { name: string; divisibility: number; supply: bigint }): Promise<EtchCheck> {
  const empty: EtchCheck = { found: false, confirmations: 0, blockHeight: null, runeId: null, runestoneName: null, divisibility: null, supply: null, symbol: null, matches: false, detail: "" };
  if (!TXID.test(txid)) return { ...empty, detail: "Not a 64-character transaction id" };
  const res = await api(`/tx/${txid}`);
  if (res.status === 404 || res.status === 400) return { ...empty, detail: `Transaction not found on Bitcoin ${networkLabel}` };
  if (!res.ok) throw new Error(`bitcoin api ${res.status}`);
  const tx = txSchema.parse(await res.json());

  const art = tryDecodeRunestone({ vout: tx.vout.map((v) => ({ scriptPubKey: { hex: v.scriptpubkey } })) });
  let confirmations = 0;
  let runeId: EtchCheck["runeId"] = null;
  if (tx.status.confirmed && tx.status.block_height && tx.status.block_hash) {
    confirmations = (await tipHeight()) - tx.status.block_height + 1;
    const ids = await api(`/block/${tx.status.block_hash}/txids`);
    if (ids.ok) runeId = { block: tx.status.block_height, tx: z.array(z.string()).parse(await ids.json()).indexOf(txid) };
  }
  const base = { ...empty, found: true, confirmations, blockHeight: tx.status.block_height ?? null, runeId };
  if (!art) return { ...base, detail: "No runestone in this transaction" };
  if (!isRunestone(art)) return { ...base, detail: "Runestone is a cenotaph: " + (art.flaws?.join(", ") || "malformed") };
  const e = art.etching;
  if (!e) return { ...base, detail: "Runestone has no etching" };

  const name = (e.runeName ?? "").replace(/[^A-Z]/g, "");
  const supply = (e.premine ?? 0n) + (e.terms?.cap ?? 0n) * (e.terms?.amount ?? 0n);
  const decoded = { ...base, runestoneName: e.runeName ?? null, divisibility: e.divisibility ?? 0, supply: supply.toString(), symbol: e.symbol ?? null };
  if (!expected) return { ...decoded, matches: true, detail: "Etching decoded" };

  const problems: string[] = [];
  if (name !== expected.name) problems.push(`name ${name || "(unnamed)"} vs ${expected.name}`);
  if ((e.divisibility ?? 0) !== expected.divisibility) problems.push(`divisibility ${e.divisibility ?? 0} vs ${expected.divisibility}`);
  if (supply !== expected.supply) problems.push(`supply ${supply} vs ${expected.supply}`);
  return { ...decoded, matches: problems.length === 0, detail: problems.length ? "Mismatch: " + problems.join("; ") : "Name, divisibility and supply match the draft" };
}

// ETH-funded etching: what a commit–reveal etch costs in sats, what that is in ETH, and which names the protocol accepts.
// No bitcoinjs here so the web quote route stays light; transaction building lives in etch-tx.ts.
import { encodeRunestone } from "@magiceden-oss/runestone-lib";
import { esplora } from "./bitcoin";

export const POSTAGE = 546n;
export const COMMIT_CONFIRMATIONS = 6; // ord: the commitment must be 6 blocks deep when the reveal is mined
export const RELAY_BUFFER_BPS = 2000n; // 20% on top of cost: fee-rate and BTC/ETH moves between quote and reveal
export const RELAY_DEADLINE_SECONDS = 48 * 3600;
export const MAX_NAME_LETTERS = 26; // 27+ letter names are reserved by the protocol

export interface Etching {
  name: string; // letters only, A–Z
  symbol: string;
  divisibility: number;
  premine: bigint; // base units
}

export function runestoneFor(e: Etching) {
  const { encodedRunestone, etchingCommitment } = encodeRunestone({ etching: { runeName: e.name, symbol: e.symbol, divisibility: e.divisibility, premine: e.premine } });
  if (!etchingCommitment) throw new Error("no etching commitment returned");
  return { runestone: Buffer.from(encodedRunestone), commitment: Buffer.from(etchingCommitment) };
}

export const commitVsize = (inputs: number) => 110n + 58n * BigInt(inputs);
export const revealVsize = (runestoneBytes: number) => 200n + BigInt(runestoneBytes);

/** Sats the relayer spends: the commit fee plus the commit output, which carries the postage and the reveal fee. */
export function etchCostSats(runestoneBytes: number, feeRate: bigint, inputs = 1) {
  return commitVsize(inputs) * feeRate + POSTAGE + revealVsize(runestoneBytes) * feeRate;
}

/**
 * Shortest name the Runes protocol accepts in the next block: ord's Rune::minimum_at_height rounded up to whole letters
 * (names one letter shorter unlock gradually inside each 17,500-block step, so they are refused until fully open).
 */
export function minimumNameLength(height: number, network: "mainnet" | "signet") {
  if (network !== "mainnet") return 1; // Signet's schedule starts at height 0 and finished long ago
  const progress = height + 1 - 840_000;
  if (progress < 0) return 13;
  if (progress >= 210_000) return 1;
  return 13 - Math.floor(progress / 17_500);
}

/** Wei for `sats` at `ethPerBtc`, plus `bufferBps`, rounded up to a whole micro-ETH so the quote reads cleanly. */
export function satsToWei(sats: bigint, ethPerBtc: number, bufferBps = 0n) {
  const rate = BigInt(Math.round(ethPerBtc * 1e6)); // ETH per BTC with 6 decimals
  const wei = (sats * rate * 10n ** 10n * (10_000n + bufferBps)) / (10n ** 6n * 10_000n); // 1 sat = 1e-8 BTC, 1 ETH = 1e18 wei
  const step = 10n ** 12n;
  return ((wei + step - 1n) / step) * step;
}

export async function ethPerBtc(): Promise<number> {
  const res = await fetch("https://api.coinbase.com/v2/exchange-rates?currency=BTC", { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`price feed ${res.status}`);
  const v = Number(((await res.json()) as { data?: { rates?: { ETH?: string } } }).data?.rates?.ETH);
  if (!(v > 1 && v < 1000)) throw new Error("price feed returned an implausible BTC/ETH rate");
  return v;
}

/** Next-block fee rate from the configured Esplora/mempool API, never below 2 sat/vB. */
export async function feeRate(): Promise<bigint> {
  const f = await esplora<{ fastestFee: number }>("/v1/fees/recommended");
  return BigInt(Math.max(2, Math.ceil(f.fastestFee)));
}

export interface EtchQuote {
  sats: bigint;
  feeRate: bigint;
  vbytes: bigint;
  ethPerBtc: number;
  costWei: bigint; // what the relayer needs at this moment
  quoteWei: bigint; // what the creator escrows: cost plus RELAY_BUFFER_BPS
}

export async function quoteEtch(e: Etching): Promise<EtchQuote> {
  const { runestone } = runestoneFor(e);
  const [rate, px] = await Promise.all([feeRate(), ethPerBtc()]);
  const sats = etchCostSats(runestone.length, rate);
  return { sats, feeRate: rate, vbytes: commitVsize(1) + revealVsize(runestone.length), ethPerBtc: px, costWei: satsToWei(sats, px), quoteWei: satsToWei(sats, px, RELAY_BUFFER_BPS) };
}

/** Why the relayer cannot etch this name right now, or null when it can. */
export function nameProblem(name: string, height: number, network: "mainnet" | "signet"): string | null {
  if (!/^[A-Z]+$/.test(name)) return "Rune names are letters A to Z";
  if (name.length > MAX_NAME_LETTERS) return `Names over ${MAX_NAME_LETTERS} letters are reserved by the Runes protocol`;
  const min = minimumNameLength(height, network);
  if (name.length < min) return `Names under ${min} letters are still locked on Bitcoin at block ${height.toLocaleString("en-US")}`;
  return null;
}

/**
 * Whether the name is already etched on Bitcoin by anyone, so a relayed etch would not create the Rune.
 * Throws when the lookup fails: callers must not etch or quote on an unknown answer.
 * shortcut: keyless UniSat open-api and no Signet index (Signet is checked against the RUNE4663 registry only); move to a keyed indexer or our own ord when traffic grows.
 */
export async function etchedOnBitcoin(name: string, network: "mainnet" | "signet"): Promise<boolean> {
  if (network !== "mainnet") return false;
  const res = await fetch(`https://open-api.unisat.io/v1/indexer/runes/${name}/info`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  const j = (await res.json().catch(() => null)) as { code?: number; data?: { rune?: string } | null } | null;
  if (!res.ok || j?.code !== 0) throw new Error(`rune index ${res.status}`);
  return j.data?.rune === name;
}

/** Sats the relay wallet can spend on a commit: the same >10k filter the commit builder uses, so Rune outputs never count. */
export async function relayFloatSats(address: string): Promise<bigint> {
  const utxos = await esplora<{ value: number }[]>(`/address/${address}/utxo`);
  return utxos.filter((u) => u.value > 10_000).reduce((s, u) => s + BigInt(u.value), 0n);
}

import { formatUnits } from "viem";

export const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const shortHash = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;

// Significant-digit formatting keeps tiny curve prices readable without scientific notation.
export function fmtNum(n: number, maxSig = 4): string {
  if (!Number.isFinite(n)) return "n/a";
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (abs >= 1e4) return Math.round(n).toLocaleString("en-US");
  if (abs >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  if (abs === 0) return "0";
  return n.toLocaleString("en-US", { maximumSignificantDigits: maxSig });
}

const SUB = "₀₁₂₃₄₅₆₇₈₉";
/** Tiny prices as 0.0₆3713: the subscript counts the zeros after the decimal point. */
export function fmtPrice(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return fmtNum(n);
  if (n >= 0.0001) return fmtNum(n, 5);
  const zeros = Math.ceil(-Math.log10(n)) - 1;
  const digits = Math.round(n * 10 ** (zeros + 4)).toString().slice(0, 4);
  return `0.0${String(zeros).split("").map((d) => SUB[Number(d)]).join("")}${digits}`;
}

export function fmtDuration(sec: number): string {
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  if (sec < 86400) return `${Math.round(sec / 3600)}h`;
  return `${Math.round(sec / 86400)}d`;
}

export const fmtEth = (wei: bigint | string, sig = 4) => fmtNum(Number(formatUnits(BigInt(wei), 18)), sig);
export const fmtUnits = (v: bigint | string, decimals: number, sig = 4) => fmtNum(Number(formatUnits(BigInt(v), decimals)), sig);

export function timeAgo(d: Date | string): string {
  const s = Math.max(1, Math.round((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Spot price in wei per whole token from curve reserves. */
export function spotPriceWei(ethReserve: bigint, tokenReserve: bigint, decimals: number): number {
  if (tokenReserve === 0n) return 0;
  return Number((ethReserve * 10n ** BigInt(decimals) * 10n ** 6n) / tokenReserve) / 1e6;
}

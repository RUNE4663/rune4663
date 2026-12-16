import "server-only";
import { readFile } from "node:fs/promises";

const EVM = /^0x[0-9a-fA-F]{40}$/;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * The $RUNE4663 token contract address, read per request from TOKEN_CA_FILE so it goes live without a rebuild.
 * Missing file or anything that is not an address renders nothing.
 */
export async function tokenCa(): Promise<string | null> {
  const file = process.env.TOKEN_CA_FILE;
  if (!file) return null;
  const v = (await readFile(file, "utf8").catch(() => "")).trim();
  return EVM.test(v) || BASE58.test(v) ? v : null;
}

import "server-only";
import { configureBitcoin } from "@rune4663/core/bitcoin";
import { network } from "@/config/networks";
import { env } from "./env";

let ready = false;
export function bitcoin() {
  if (!ready) {
    configureBitcoin(env().BITCOIN_API_URL, network.bitcoinNetwork === "mainnet" ? "mainnet" : "Signet");
    ready = true;
  }
}
export { checkEtching, tipHeight, TXID } from "@rune4663/core/bitcoin";

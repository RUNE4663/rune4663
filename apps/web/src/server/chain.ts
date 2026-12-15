import "server-only";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { robinhood } from "@/lib/chain";
import { env } from "./env";

let pub: ReturnType<typeof createPublicClient> | null = null;

export function publicClient() {
  pub ??= createPublicClient({ chain: robinhood, transport: http(env().RPC_URL) });
  return pub;
}

export function operatorAccount() {
  return privateKeyToAccount(env().OPERATOR_PRIVATE_KEY as `0x${string}`);
}

export function operatorWallet() {
  return createWalletClient({ chain: robinhood, account: operatorAccount(), transport: http(env().RPC_URL) });
}

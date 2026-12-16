import type { Address } from "viem";
import { z } from "zod";
import baked from "./deployment.generated.json";

const addr = z.string().regex(/^0x[0-9a-fA-F]{40}$/).transform((v) => v as Address);
const deployment = z.object({
  chainId: z.number(),
  startBlock: z.number(),
  contracts: z.object({
    registry: z.object({ proxy: addr, implementation: addr }),
    tokenImpl: z.object({ address: addr }),
    launchpad: z.object({ proxy: addr, implementation: addr }),
    verifier: z.object({ address: addr }),
    pass: z.object({ proxy: addr, implementation: addr }),
    batch: z.object({ proxy: addr, implementation: addr }),
    vault: z.object({ proxy: addr, implementation: addr }),
    rewards: z.object({ proxy: addr, implementation: addr }),
    pqVault: z.object({ proxy: addr, implementation: addr }),
    editions: z.object({ proxy: addr, implementation: addr }),
    timelock: z.object({ address: addr, minDelay: z.number() }).optional(),
  }),
});
export type Deployment = z.infer<typeof deployment>;

export interface NetworkConfig {
  key: "testnet" | "mainnet" | "local";
  chainId: number;
  chainName: string;
  publicRpc: string;
  explorer: string;
  bitcoinNetwork: "signet" | "mainnet";
  bitcoinExplorer: string;
  bitcoinConfirmations: number;
  siteUrl: string;
  deployment: Deployment | null;
}

// Deployment files are optional at build time so the site can render before contracts exist.
function load(raw: unknown): Deployment | null {
  const parsed = deployment.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

const NETWORK = process.env.NEXT_PUBLIC_NETWORK === "mainnet" ? "mainnet" : process.env.NEXT_PUBLIC_NETWORK === "local" ? "local" : "testnet";

// Local mode drives end-to-end runs against a Hardhat node; production builds only ever set testnet or mainnet.
const local: NetworkConfig = {
  key: "local",
  chainId: 31337,
  chainName: "Local node",
  publicRpc: "http://127.0.0.1:8545",
  explorer: "http://127.0.0.1:8545",
  bitcoinNetwork: "signet",
  bitcoinExplorer: "https://mempool.space/signet",
  bitcoinConfirmations: 1,
  siteUrl: "http://localhost:3463",
  deployment: load(baked),
};

export const network: NetworkConfig =
  NETWORK === "local"
    ? local
    : NETWORK === "mainnet"
    ? {
        key: "mainnet",
        chainId: 4663,
        chainName: "Robinhood Chain",
        publicRpc: "https://rpc.mainnet.chain.robinhood.com",
        explorer: "https://robinhoodchain.blockscout.com",
        bitcoinNetwork: "mainnet",
        bitcoinExplorer: "https://mempool.space",
        bitcoinConfirmations: 6,
        siteUrl: "https://rune4663.com",
        deployment: load(baked),
      }
    : {
        key: "testnet",
        chainId: 46630,
        chainName: "Robinhood Chain Testnet",
        publicRpc: "https://rpc.testnet.chain.robinhood.com",
        explorer: "https://explorer.testnet.chain.robinhood.com",
        bitcoinNetwork: "signet",
        bitcoinExplorer: "https://mempool.space/signet",
        bitcoinConfirmations: 1, // Signet: one block is final enough for testnet; mainnet waits for 6
        siteUrl: "https://testnet.rune4663.com",
        deployment: load(baked),
      };

export const explorerTx = (hash: string) => `${network.explorer}/tx/${hash}`;
export const explorerAddress = (a: string) => `${network.explorer}/address/${a}`;
export const bitcoinTx = (txid: string) => `${network.bitcoinExplorer}/tx/${txid}`;

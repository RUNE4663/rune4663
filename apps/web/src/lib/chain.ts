import { defineChain } from "viem";
import { network } from "@/config/networks";

export const robinhood = defineChain({
  id: network.chainId,
  name: network.chainName,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [network.publicRpc] } },
  blockExplorers: { default: { name: "Blockscout", url: network.explorer } },
  testnet: network.key === "testnet",
});

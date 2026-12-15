import { configVariable, defineConfig } from "hardhat/config";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";
import hardhatUpgrades from "@openzeppelin/hardhat-upgrades";

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers, hardhatUpgrades],
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", viaIR: true },
  },
  chainDescriptors: {
    46630: {
      name: "Robinhood Chain Testnet",
      blockExplorers: {
        blockscout: { name: "Robinhood Testnet Explorer", url: "https://explorer.testnet.chain.robinhood.com", apiUrl: "https://explorer.testnet.chain.robinhood.com/api" },
      },
    },
    4663: {
      name: "Robinhood Chain",
      blockExplorers: {
        blockscout: { name: "Robinhood Chain Blockscout", url: "https://robinhoodchain.blockscout.com", apiUrl: "https://robinhoodchain.blockscout.com/api" },
      },
    },
  },
  networks: {
    // Local node for end-to-end runs; never used for a public deployment.
    localhost: { type: "http", chainType: "generic", chainId: 31337, url: "http://127.0.0.1:8545" },
    rhTestnet: {
      type: "http",
      chainType: "generic",
      chainId: 46630,
      url: configVariable("RH_TESTNET_RPC_URL"),
      accounts: [configVariable("DEPLOYER_PRIVATE_KEY")],
    },
    rhMainnet: {
      type: "http",
      chainType: "generic",
      chainId: 4663,
      url: configVariable("RH_MAINNET_RPC_URL"),
      accounts: [configVariable("DEPLOYER_PRIVATE_KEY")],
    },
  },
  verify: { blockscout: { enabled: true }, etherscan: { enabled: false }, sourcify: { enabled: false } },
});

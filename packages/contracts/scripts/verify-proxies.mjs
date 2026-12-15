// Verifies the ERC1967 proxies on Blockscout with the exact build the upgrades plugin deployed.
// Usage: node scripts/verify-proxies.mjs <rhTestnet|rhMainnet>
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// upgrades-core is a dependency of the upgrades plugin, so resolve it from there.
const plugin = createRequire(import.meta.url).resolve("@openzeppelin/hardhat-upgrades/package.json");
const core = createRequire(plugin).resolve("@openzeppelin/upgrades-core/package.json").replace(/package\.json$/, "");
const buildInfo = JSON.parse(readFileSync(`${core}artifacts/build-info-v5.json`, "utf8"));
const artifact = JSON.parse(readFileSync(`${core}artifacts/@openzeppelin/contracts-v5/proxy/ERC1967/ERC1967Proxy.sol/ERC1967Proxy.json`, "utf8"));

const net = process.argv[2];
const explorer = { rhTestnet: "https://explorer.testnet.chain.robinhood.com", rhMainnet: "https://robinhoodchain.blockscout.com" }[net];
if (!explorer) throw new Error("network must be rhTestnet or rhMainnet");
const headers = { "user-agent": "curl/8.7.1", accept: "application/json" };
const get = async (path) => (await fetch(`${explorer}${path}`, { headers })).json();
const sourceName = Object.keys(buildInfo.input.sources).find((s) => s.endsWith("ERC1967/ERC1967Proxy.sol"));

const contracts = JSON.parse(readFileSync(new URL(`../deployments/${net}.json`, import.meta.url), "utf8")).contracts;
for (const [name, c] of Object.entries(contracts)) {
  if (!c.proxy) continue;
  const info = await get(`/api/v2/smart-contracts/${c.proxy}`);
  if (info.is_verified) { console.log(`${name}: already verified`); continue; }
  const addr = await get(`/api/v2/addresses/${c.proxy}`);
  const tx = await get(`/api/v2/transactions/${addr.creation_transaction_hash}`);
  const input = tx.raw_input.toLowerCase();
  const bytecode = artifact.bytecode.toLowerCase();
  if (!input.startsWith(bytecode)) throw new Error(`${name}: creation code does not match the plugin's ERC1967Proxy build`);
  const body = new URLSearchParams({
    module: "contract",
    action: "verifysourcecode",
    contractaddress: c.proxy,
    sourceCode: JSON.stringify(buildInfo.input),
    codeformat: "solidity-standard-json-input",
    contractname: `${sourceName}:ERC1967Proxy`,
    compilerversion: `v${buildInfo.solcLongVersion}`,
    constructorArguements: input.slice(bytecode.length),
  });
  const res = await (await fetch(`${explorer}/api`, { method: "POST", headers: { ...headers, "content-type": "application/x-www-form-urlencoded" }, body })).json();
  console.log(`${name}: submitted ${res.status === "1" ? "ok" : "failed"} ${res.result ?? res.message}`);
}

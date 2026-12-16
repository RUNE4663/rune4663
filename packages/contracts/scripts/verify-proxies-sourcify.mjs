// Verifies the ERC1967 proxies on Sourcify with the exact build the upgrades plugin deployed. Used where the
// Blockscout API is unreachable (mainnet Blockscout sits behind a Cloudflare challenge).
// Usage: node scripts/verify-proxies-sourcify.mjs <rhTestnet|rhMainnet>
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const plugin = createRequire(import.meta.url).resolve("@openzeppelin/hardhat-upgrades/package.json");
const core = createRequire(plugin).resolve("@openzeppelin/upgrades-core/package.json").replace(/package\.json$/, "");
const buildInfo = JSON.parse(readFileSync(`${core}artifacts/build-info-v5.json`, "utf8"));
const sourceName = Object.keys(buildInfo.input.sources).find((s) => s.endsWith("ERC1967/ERC1967Proxy.sol"));

const net = process.argv[2];
const chainId = { rhTestnet: 46630, rhMainnet: 4663 }[net];
if (!chainId) throw new Error("network must be rhTestnet or rhMainnet");
const API = "https://sourcify.dev/server";
const contracts = JSON.parse(readFileSync(new URL(`../deployments/${net}.json`, import.meta.url), "utf8")).contracts;

for (const [name, c] of Object.entries(contracts)) {
  if (!c.proxy) continue;
  const res = await fetch(`${API}/v2/verify/${chainId}/${c.proxy}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ stdJsonInput: buildInfo.input, compilerVersion: buildInfo.solcLongVersion, contractIdentifier: `${sourceName}:ERC1967Proxy` }),
  });
  const body = await res.json();
  if (res.status === 409) { console.log(`${name}: already verified`); continue; }
  if (!res.ok) { console.log(`${name}: rejected ${res.status} ${body.customCode ?? ""} ${body.message ?? ""}`); continue; }
  let job;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    job = await (await fetch(`${API}/v2/verify/${body.verificationId}`)).json();
    if (job.isJobCompleted) break;
  }
  console.log(`${name}: ${job?.contract?.match ?? job?.contract?.runtimeMatch ?? "no match"} ${job?.error?.message ?? ""}`);
}

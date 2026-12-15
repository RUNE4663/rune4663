import { existsSync, readFileSync, writeFileSync } from "node:fs";

// Bakes exactly one network's deployment into the build so a testnet bundle can never hold mainnet addresses.
const net = { mainnet: "rhMainnet", local: "localhost" }[process.env.NEXT_PUBLIC_NETWORK ?? ""] ?? "rhTestnet";
const src = new URL(`../../../packages/contracts/deployments/${net}.json`, import.meta.url);
const data = existsSync(src) ? JSON.parse(readFileSync(src, "utf8")) : null;
writeFileSync(new URL("../src/config/deployment.generated.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
console.log(`deployment: ${net} ${data ? "found" : "not deployed yet"}`);

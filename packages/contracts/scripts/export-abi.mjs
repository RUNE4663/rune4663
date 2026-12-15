import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

// ABIs are generated from Hardhat artifacts so the frontend can never drift from the compiled contracts.
const NAMES = ["RuneOriginRegistry", "RuneMirrorToken", "RuneLaunchpad", "RuneOriginPass", "RuneBlindBatch", "RuneMirrorVault", "RuneRewardRounds", "RunePQVault", "RuneEditions"];
mkdirSync("abi", { recursive: true });
let index = "";
for (const n of NAMES) {
  const { abi } = JSON.parse(readFileSync(`artifacts/contracts/${n}.sol/${n}.json`, "utf8"));
  const id = n.charAt(0).toLowerCase() + n.slice(1) + "Abi";
  writeFileSync(`abi/${n}.ts`, `export const ${id} = ${JSON.stringify(abi, null, 2)} as const;\n`);
  index += `export { ${id} } from "./${n}";\n`;
}
writeFileSync("abi/index.ts", index);
console.log(`exported ${NAMES.length} ABIs`);

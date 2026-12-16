import type { HardhatEthers } from "@nomicfoundation/hardhat-ethers/types";

// Every UUPS proxy in the suite; the timelock takes admin + upgrade rights on each.
export const PROXY_KEYS = ["registry", "launchpad", "pass", "batch", "vault", "rewards", "pqVault", "editions"] as const;
export const UPGRADE_DELAY = 24 * 60 * 60;

const ADMIN = "0x" + "00".repeat(32);

/// Grants DEFAULT_ADMIN_ROLE + UPGRADER_ROLE to the timelock, then the hot key renounces both. Pause and operator roles stay hot.
/// Idempotent: a rerun after a partial failure picks up where it stopped.
export async function handover(ethers: HardhatEthers, proxies: string[], timelock: string, log: (m: string) => void = () => {}) {
  const [me] = await ethers.getSigners();
  for (const addr of proxies) {
    const c = await ethers.getContractAt("RuneEditions", addr); // any suite contract: only AccessControl is used
    const UPGRADER = await c.getFunction("UPGRADER_ROLE")();
    for (const role of [ADMIN, UPGRADER]) {
      if (!(await c.getFunction("hasRole")(role, timelock))) await (await c.getFunction("grantRole")(role, timelock)).wait();
    }
    // Admin last: renouncing it first would leave no way to finish the upgrader move.
    for (const role of [UPGRADER, ADMIN]) {
      if (await c.getFunction("hasRole")(role, me!.address)) await (await c.getFunction("renounceRole")(role, me!.address)).wait();
    }
    log(addr);
  }
}

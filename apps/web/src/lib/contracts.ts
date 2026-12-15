import {
  runeBlindBatchAbi, runeEditionsAbi, runeLaunchpadAbi, runeMirrorTokenAbi, runeMirrorVaultAbi,
  runeOriginPassAbi, runeOriginRegistryAbi, runePQVaultAbi, runeRewardRoundsAbi,
} from "@rune4663/contracts/abi";
import { network } from "@/config/networks";

const d = network.deployment?.contracts;
export const deployed = Boolean(d);

/** Address + ABI pairs ready to spread into wagmi calls. */
export const C = d
  ? {
      registry: { address: d.registry.proxy, abi: runeOriginRegistryAbi },
      launchpad: { address: d.launchpad.proxy, abi: runeLaunchpadAbi },
      pass: { address: d.pass.proxy, abi: runeOriginPassAbi },
      batch: { address: d.batch.proxy, abi: runeBlindBatchAbi },
      vault: { address: d.vault.proxy, abi: runeMirrorVaultAbi },
      rewards: { address: d.rewards.proxy, abi: runeRewardRoundsAbi },
      pqVault: { address: d.pqVault.proxy, abi: runePQVaultAbi },
      editions: { address: d.editions.proxy, abi: runeEditionsAbi },
    }
  : null;
export const tokenAbi = runeMirrorTokenAbi;

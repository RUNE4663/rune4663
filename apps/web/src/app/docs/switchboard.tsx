import { network } from "@/config/networks";
import { C } from "@/lib/contracts";
import { publicClient } from "@/server/chain";

const pausedAbi = [{ type: "function", name: "paused", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] }] as const;
const delayAbi = [{ type: "function", name: "getMinDelay", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] }] as const;

// One pause per contract, so a problem in one feature never freezes the others.
const SWITCHES = [
  ["launchpad", "Launches, buys and sells"],
  ["batch", "Blind Batch commitments (reveal, settle, claim stay open)"],
  ["registry", "Drafts, anchors and ETH etch quotes"],
  ["vault", "Mirror releases and return requests"],
  ["pqVault", "PQ Vault keys, deposits and withdrawals"],
  ["editions", "Editions mint, list and buy (unlist stays open)"],
] as const;

export async function Switchboard() {
  const c = C;
  if (!c) return null;
  const client = publicClient();
  const tl = network.deployment?.contracts.timelock;
  const [rows, delay] = await Promise.all([
    Promise.all(SWITCHES.map(async ([k, label]) => {
      const paused = await client.readContract({ address: c[k].address, abi: pausedAbi, functionName: "paused" }).catch(() => null);
      return paused === null ? null : { k, label, paused };
    })),
    tl ? client.readContract({ address: tl.address, abi: delayAbi, functionName: "getMinDelay" }).catch(() => null) : null,
  ]);
  const live = rows.filter((r) => r !== null);
  if (!live.length) return null;
  return (
    <div className="heat overflow-hidden rounded-[16px] glass">
      <ul className="divide-y divide-line">
        {live.map((r) => (
          <li key={r.k} className="flex items-center justify-between gap-4 px-5 py-3">
            <span className="text-[14px] text-fg-2">{r.label}</span>
            <span className={`inline-flex items-center gap-2 font-mono text-[12px] ${r.paused ? "text-neg" : "text-pos"}`}>
              <span className={`size-1.5 rounded-full ${r.paused ? "bg-neg" : "bg-pos"}`} aria-hidden />
              {r.paused ? "Paused" : "Open"}
            </span>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-5 py-3 font-mono text-[12px] text-fg-3">
        read live from {network.chainName} · paused() on each proxy{delay ? ` · upgrade delay ${Number(delay) / 3600} h, read from RuneUpgradeTimelock` : ""}
      </p>
    </div>
  );
}

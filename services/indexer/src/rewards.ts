export type HolderInput = { address: string; balance: bigint; heldSeconds: number };

const MAX_HOLD_WEIGHT = 30 * 86400;
export const MIN_PAYOUT = 10n ** 12n;

/**
 * Splits `pool` by balance × min(time held, 30 days). With four or more holders each wallet is capped at
 * a quarter of the round and the excess is spread over the rest; dust under MIN_PAYOUT is dropped.
 */
export function allocate(holders: HolderInput[], pool: bigint) {
  let rows = holders.map((h) => ({ address: h.address, weight: h.balance * BigInt(Math.min(h.heldSeconds, MAX_HOLD_WEIGHT)), amount: 0n })).filter((r) => r.weight > 0n);
  const cap = rows.length >= 4 ? pool / 4n : 0n;
  let remaining = pool;
  let open = rows;
  for (let pass = 0; pass < 8 && open.length && remaining > 0n; pass++) {
    const w = open.reduce((s, r) => s + r.weight, 0n);
    const capped: typeof rows = [];
    let spent = 0n;
    for (const r of open) {
      const share = (remaining * r.weight) / w;
      const room = cap ? cap - r.amount : share;
      const add = share < room ? share : room;
      r.amount += add;
      spent += add;
      if (cap && r.amount >= cap) capped.push(r);
    }
    remaining -= spent;
    open = open.filter((r) => !capped.includes(r));
    if (!capped.length) break;
  }
  rows = rows.filter((r) => r.amount >= MIN_PAYOUT);
  const total = rows.reduce((s, r) => s + r.amount, 0n);
  return { rows: rows.map(({ address, amount }) => ({ address, amount })), total, cap, minPayout: MIN_PAYOUT };
}

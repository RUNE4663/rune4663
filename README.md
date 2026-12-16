<p align="center">
  <img src="apps/web/src/app/opengraph-image.jpg" alt="RUNE4663" width="100%" />
</p>

<h1 align="center">ᚱᚢᚾᛖ 4663</h1>

<p align="center">
  <b>Bitcoin Runes, launched on Robinhood Chain.</b><br />
  Launch with ETH. 0% platform fees. ZK + post-quantum.
</p>

<p align="center">
  <a href="https://rune4663.com">rune4663.com</a> ·
  <a href="https://testnet.rune4663.com">testnet</a> ·
  <a href="https://x.com/rune4663">@rune4663</a>
</p>

---

Every Rune starts its life on Bitcoin. RUNE4663 gives it a second one on Robinhood Chain (chain 4663) without letting go of where it came from.

You pay in ETH. The relayer etches your Rune on Bitcoin, the registry anchors the etching, and a mirror token goes live with a fixed supply that matches the runestone. Each Rune gets an **Origin Passport**: one page that ties the Bitcoin txid, the Rune ID, the supply, the market and every lifecycle receipt together, all of it checkable on-chain.

> The artifact is public. The participant is a proof, not a profile.

## What's inside

| | |
|---|---|
| **Origin Passport** | A canonical page per Rune: etching tx, confirmations, Rune ID, supply, market, reserve and withdrawal history. |
| **ETH-funded etching** | Pay one quote in ETH. The relayer handles the commit/reveal on Bitcoin. RUNE4663 takes 0% of it. |
| **Artifact lifecycle** | `Draft → Anchored → Verified → Open → Flowing → Returned`, with a receipt at every step. |
| **Blind Batch** | Commit privately, the batch closes, everyone clears at one price and unfilled ETH goes back. Fairness comes from the mechanism, not from outrunning bots. |
| **Origin Pass** | A Groth16 proof of eligibility from a BTC/Runes snapshot. Your source address stays hidden, and a nullifier stops a pass from being used twice. |
| **PQ Vault** | ML-DSA signed authorization and ML-KEM encrypted recovery for selected vault actions. |
| **Mirror Vault** | Return a mirror token, it burns, and the Rune is released back on Bitcoin. Reserve deltas are public. |
| **Reward Rounds** | Market Charter fees go back to holders in Merkle-claim rounds, computed from holding time and reproducible from public events. |
| **Editions** | Burn-to-mint collections with traits seeded by Bitcoin block hashes. |
| **Public API + SDK** | Read-only markets, passports, candles, holders, trades and lifecycle events, with CORS open. |

## Contracts on Robinhood Chain

All contracts are UUPS proxies, verified on Blockscout.

| Contract | Mainnet (4663) | Testnet (46630) |
|---|---|---|
| `RuneOriginRegistry` | [`0xF5Ad…64a4`](https://robinhoodchain.blockscout.com/address/0xF5Ad7b4f94b3e7585618C42c66bd4049229964a4) | [`0xEC6f…92d1`](https://explorer.testnet.chain.robinhood.com/address/0xEC6f63d55282985BfF20DC9C5fE49779e52692d1) |
| `RuneLaunchpad` | [`0x2892…fdb7`](https://robinhoodchain.blockscout.com/address/0x2892164fA192425B0D274A73c79701FD02C7fdb7) | [`0xa160…5188`](https://explorer.testnet.chain.robinhood.com/address/0xa1602b856289257679bf6466F282B0B8907d5188) |
| `RuneOriginPass` | [`0xeF34…77E3`](https://robinhoodchain.blockscout.com/address/0xeF345c7F0051BEb6ef14D56ebBD5B8aeAD1c77E3) | see `rhTestnet.json` |
| `RuneOriginPassVerifier` | [`0x493e…BA3D`](https://robinhoodchain.blockscout.com/address/0x493eDB15EDEe7BEc2c4D3F8fF50f6ad2D2aFBA3D) | see `rhTestnet.json` |
| `RuneBlindBatch` | [`0xcd87…b723`](https://robinhoodchain.blockscout.com/address/0xcd879A07A968C3E7dc2659c52b930C6a3F51b723) | see `rhTestnet.json` |
| `RuneMirrorVault` | [`0xd02f…5a02`](https://robinhoodchain.blockscout.com/address/0xd02f8B21085F65C07179F9c3F0B022d10D0F5a02) | see `rhTestnet.json` |
| `RuneRewardRounds` | [`0xE741…0EE7`](https://robinhoodchain.blockscout.com/address/0xE741Ae0f84a878C107876B2988e01d4c22A20EE7) | see `rhTestnet.json` |
| `RunePQVault` | [`0xb41C…eF4A`](https://robinhoodchain.blockscout.com/address/0xb41C21E51295EE4D48DF88B3CD662d1D8902eF4A) | see `rhTestnet.json` |
| `RuneEditions` | [`0x0dfA…1d5D`](https://robinhoodchain.blockscout.com/address/0x0dfA89E02b39403AE6C24B98d0a50c5126D51d5D) | see `rhTestnet.json` |
| `RuneMirrorToken` (clone impl) | [`0x4996…a6EB`](https://robinhoodchain.blockscout.com/address/0x49962B7E0D45F45d86C9Cf85df3590f53Cbfa6EB) | see `rhTestnet.json` |

The full address books, implementations included, are in [`packages/contracts/deployments/`](packages/contracts/deployments).

## How it fits together

```
 Bitcoin ──runestone──▶ indexer ──anchor/verify──▶ RuneOriginRegistry
    ▲                     │                              │
    │ etch (commit/reveal) │ operator workers             ▼
 relayer ◀── ETH quote ── web ◀── API/SDK ── Postgres ◀── RuneLaunchpad ─▶ RuneMirrorToken
                                                         │
                       RuneBlindBatch · RuneOriginPass · RuneMirrorVault
                       RuneRewardRounds · RunePQVault · RuneEditions
```

## Repo layout

```
apps/web            Next.js 16 app: launch, markets, passports, portfolio, docs, read API
services/indexer    viem poller, Bitcoin watcher, operator workers, ETH-funded etch relayer
packages/contracts  Solidity + Hardhat 3, deploy scripts, deployments/
packages/core       Runestone decoding, etch math and tx builders
packages/zk         Origin Pass circuit and Poseidon tree
packages/sdk        Typed read client for the public API
packages/db         Prisma schema and client
infra               systemd units, Caddy, release and backup scripts
```

## Run it locally

Needs Node 22+, pnpm 10 and Postgres.

```bash
pnpm install
DATABASE_URL=postgresql://x@localhost/x pnpm --filter @rune4663/db generate

# chain + contracts
cd packages/contracts
npx hardhat node
npx hardhat run scripts/deploy.ts --network localhost

# app (another terminal)
cd apps/web
cp .env.example .env.local
NEXT_PUBLIC_NETWORK=local pnpm dev
```

Seed some markets with `npx hardhat run scripts/e2e-seed.ts --network localhost`, then start `services/indexer` with `NETWORK=local WORKERS=on`.

## Tests

```bash
pnpm --filter @rune4663/contracts test   # Hardhat
pnpm test                                # unit tests across the workspace
pnpm --filter @rune4663/web e2e          # Playwright, against the local stack
```

## License

[Apache 2.0](LICENSE)

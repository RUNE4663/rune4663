"use client";

import { buildTree, commitmentOf, nullifierHashOf, randomField } from "@rune4663/zk/tree";

export type PassIdentity = { nullifier: string; trapdoor: string };
const KEY = `rune4663-pass-${process.env.NEXT_PUBLIC_NETWORK ?? "testnet"}`;

/** The pass secret lives only in this browser. Losing it means asking for a new pass, nothing on-chain links the two. */
export function loadIdentity(): PassIdentity | null {
  try {
    const v = localStorage.getItem(KEY);
    return v ? (JSON.parse(v) as PassIdentity) : null;
  } catch {
    return null;
  }
}
export function newIdentity(): PassIdentity {
  const id = { nullifier: randomField().toString(), trapdoor: randomField().toString() };
  localStorage.setItem(KEY, JSON.stringify(id));
  return id;
}
export function importIdentity(json: string): PassIdentity {
  const v = JSON.parse(json) as PassIdentity;
  if (!/^\d+$/.test(v.nullifier) || !/^\d+$/.test(v.trapdoor)) throw new Error("Not a pass backup");
  localStorage.setItem(KEY, JSON.stringify(v));
  return v;
}
export const commitmentFor = (id: PassIdentity) => commitmentOf(BigInt(id.nullifier), BigInt(id.trapdoor)).toString();

export type ChainProof = { root: bigint; nullifierHash: bigint; a: [bigint, bigint]; b: [[bigint, bigint], [bigint, bigint]]; c: [bigint, bigint] };

/** Membership proof against the latest published root, bound to one scope and one wallet signal. */
export async function provePass(id: PassIdentity, scope: bigint, signal: bigint): Promise<ChainProof> {
  const res = await fetch("/api/pass/tree");
  const { data } = (await res.json()) as { data: { leaves: string[]; roots: { root: string; issuedCount: number }[] } };
  const latest = data.roots[0];
  if (!latest) throw new Error("No pass root published yet");
  const leaves = data.leaves.slice(0, latest.issuedCount).map(BigInt);
  const mine = commitmentFor(id);
  const index = leaves.findIndex((l) => l.toString() === mine);
  if (index < 0) throw new Error("Your pass joins the next root; try again in a few minutes");
  const tree = buildTree(leaves);
  if (tree.root.toString() !== latest.root) throw new Error("Local tree does not match the published root");
  const { pathElements, pathIndices } = tree.proof(index);
  const nullifierHash = nullifierHashOf(BigInt(id.nullifier), scope);
  const snarkjs = await import("snarkjs");
  const { proof } = await snarkjs.groth16.fullProve(
    { root: tree.root, nullifierHash, scope, signal_: signal, nullifier: BigInt(id.nullifier), trapdoor: BigInt(id.trapdoor), pathElements, pathIndices } as never,
    "/zk/origin_pass.wasm",
    "/zk/origin_pass.zkey",
  );
  const p = proof as unknown as { pi_a: string[]; pi_b: string[][]; pi_c: string[] };
  return {
    root: tree.root,
    nullifierHash,
    a: [BigInt(p.pi_a[0]!), BigInt(p.pi_a[1]!)],
    b: [[BigInt(p.pi_b[0]![1]!), BigInt(p.pi_b[0]![0]!)], [BigInt(p.pi_b[1]![1]!), BigInt(p.pi_b[1]![0]!)]],
    c: [BigInt(p.pi_c[0]!), BigInt(p.pi_c[1]!)],
  };
}
export const EMPTY_PROOF: ChainProof = { root: 0n, nullifierHash: 0n, a: [0n, 0n], b: [[0n, 0n], [0n, 0n]], c: [0n, 0n] };

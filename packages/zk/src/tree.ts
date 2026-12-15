import { poseidon2 } from "poseidon-lite";

export const DEPTH = 16;
export const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

const zeros: bigint[] = [0n];
for (let i = 0; i < DEPTH; i++) zeros.push(poseidon2([zeros[i]!, zeros[i]!]));

export const commitmentOf = (nullifier: bigint, trapdoor: bigint) => poseidon2([nullifier, trapdoor]);
export const nullifierHashOf = (nullifier: bigint, scope: bigint) => poseidon2([nullifier, scope]);

// Sparse fixed-depth Poseidon tree; only non-zero subtrees are stored.
export function buildTree(leaves: bigint[]) {
  if (leaves.length > 2 ** DEPTH) throw new Error("tree full");
  const layers: bigint[][] = [leaves.slice()];
  for (let d = 0; d < DEPTH; d++) {
    const cur = layers[d]!;
    const next: bigint[] = [];
    for (let i = 0; i < cur.length; i += 2) next.push(poseidon2([cur[i]!, cur[i + 1] ?? zeros[d]!]));
    layers.push(next);
  }
  const root = layers[DEPTH]![0] ?? zeros[DEPTH]!;
  const proof = (index: number) => {
    const pathElements: bigint[] = [];
    const pathIndices: number[] = [];
    for (let d = 0, i = index; d < DEPTH; d++, i >>= 1) {
      pathElements.push(layers[d]![i ^ 1] ?? zeros[d]!);
      pathIndices.push(i & 1);
    }
    return { pathElements, pathIndices };
  };
  return { root, proof };
}

export function randomField(): bigint {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return BigInt("0x" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")) % FIELD;
}

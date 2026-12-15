import type { Address, Hex } from "viem";

export const PQ_DOMAIN = (chainId: number, verifyingContract: Address) => ({ name: "RUNE4663 PQ Vault", version: "1", chainId, verifyingContract }) as const;

export const WITHDRAW_TYPES = {
  Withdraw: [
    { name: "owner", type: "address" },
    { name: "token", type: "address" },
    { name: "amount", type: "uint256" },
    { name: "to", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "pqKeyHash", type: "bytes32" },
  ],
} as const;

export const RECOVER_TYPES = {
  Recover: [
    { name: "accountId", type: "uint256" },
    { name: "newOwner", type: "address" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "pqKeyHash", type: "bytes32" },
  ],
} as const;

export type WithdrawMsg = { owner: Address; token: Address; amount: bigint; to: Address; nonce: bigint; deadline: bigint; pqKeyHash: Hex };
export type RecoverMsg = { accountId: bigint; newOwner: Address; nonce: bigint; deadline: bigint; pqKeyHash: Hex };

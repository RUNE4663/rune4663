"use client";

import { useState } from "react";
import { BaseError, ContractFunctionRevertedError, type Abi, type Address, type Hash } from "viem";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { network } from "@/config/networks";

export type TxRequest = { address: Address; abi: Abi | readonly unknown[]; functionName: string; args?: readonly unknown[]; value?: bigint; dataSuffix?: `0x${string}` };
export type TxState = { status: "idle" | "signing" | "pending" | "done" | "error"; hash?: Hash; message?: string };

/** Turns viem errors into one readable line: the revert name when there is one. */
export function errorLine(e: unknown): string {
  if (e instanceof BaseError) {
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) return revert.data?.errorName ? `Reverted: ${revert.data.errorName}` : revert.shortMessage;
    return e.shortMessage;
  }
  return e instanceof Error ? e.message.split("\n")[0]! : "Transaction failed";
}

/** Simulate, sign, wait. Simulation first so a revert shows before the wallet opens. */
export function useTx() {
  const [state, setState] = useState<TxState>({ status: "idle" });
  const { address, chainId } = useAccount();
  const client = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  async function send(req: TxRequest) {
    if (!address || !client) return setState({ status: "error", message: "Connect a wallet first" }), null;
    if (chainId !== network.chainId) return setState({ status: "error", message: `Switch to ${network.chainName}` }), null;
    try {
      setState({ status: "signing" });
      await client.simulateContract({ ...(req as object), account: address } as never);
      const hash = await writeContractAsync(req as never);
      setState({ status: "pending", hash });
      const rc = await client.waitForTransactionReceipt({ hash });
      if (rc.status !== "success") throw new Error("Transaction reverted on-chain");
      setState({ status: "done", hash });
      return rc;
    } catch (e) {
      setState((s) => ({ status: "error", hash: s.hash, message: errorLine(e) }));
      return null;
    }
  }
  return { state, send, reset: () => setState({ status: "idle" }) };
}

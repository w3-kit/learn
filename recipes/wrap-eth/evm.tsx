"use client";

import { useEffect, useState } from "react";
import {
  useAccount,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import {
  formatEther,
  parseEther,
  type PublicClient,
  type WalletClient,
} from "viem";

// ★ WETH9: deposit locks the chain's native ETH and mints the same amount of WETH.
//    withdraw burns WETH and sends ETH back to the caller.
export const wethAbi = [
  {
    name: "deposit",
    type: "function",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
  {
    name: "withdraw",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "wad", type: "uint256" }],
    outputs: [],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;

// deposit() wraps that chain's native ETH.
// name(), symbol(), decimals(), and deposit() were checked on each of these
// on 2026-12-04. Arbitrum's entry is an aeWETH proxy: the interface matches
// WETH9, and the bytecode does not. Polygon's bridged WETH is omitted.
// deposit() reverts there and it does not wrap POL.
export const WETH_BY_CHAIN_ID = {
  1: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  10: "0x4200000000000000000000000000000000000006",
  8453: "0x4200000000000000000000000000000000000006",
  // aeWETH (WETH9-compatible proxy), not the original WETH9 bytecode.
  42161: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
  // Uniswap's Sepolia WETH9. An older Sepolia WETH9 also lives at
  // 0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9 and is what some L1 gateways use.
  11155111: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14",
} as const;

export type WethChainId = keyof typeof WETH_BY_CHAIN_ID;

export function wethAddress(chainId: number): `0x${string}` {
  const address = WETH_BY_CHAIN_ID[chainId as WethChainId];
  if (!address) {
    throw new Error(
      `No canonical WETH9 for chain ${chainId}. Confirm name(), symbol(), decimals(), and deposit() on that chain before adding an address.`,
    );
  }
  return address;
}

function requireAccount(walletClient: WalletClient) {
  const account = walletClient.account;
  const chain = walletClient.chain;
  if (!account) throw new Error("Wallet client has no account");
  if (!chain) throw new Error("Wallet client has no chain");
  return { account, chain };
}

// ★ Programmatic wrap. `amountWei` is ETH in wei. 1 ETH = 10n ** 18n.
export async function wrapEth(
  walletClient: WalletClient,
  publicClient: PublicClient,
  amountWei: bigint,
) {
  const { account, chain } = requireAccount(walletClient);
  const hash = await walletClient.writeContract({
    address: wethAddress(chain.id),
    abi: wethAbi,
    functionName: "deposit",
    value: amountWei,
    account,
    chain,
  });
  return publicClient.waitForTransactionReceipt({ hash });
}

// ★ Programmatic unwrap. The caller must hold the WETH. There is no allowance step.
export async function unwrapEth(
  walletClient: WalletClient,
  publicClient: PublicClient,
  amountWei: bigint,
) {
  const { account, chain } = requireAccount(walletClient);
  const hash = await walletClient.writeContract({
    address: wethAddress(chain.id),
    abi: wethAbi,
    functionName: "withdraw",
    args: [amountWei],
    account,
    chain,
  });
  return publicClient.waitForTransactionReceipt({ hash });
}

export async function readWethBalance(
  publicClient: PublicClient,
  account: `0x${string}`,
  chainId: number,
) {
  return publicClient.readContract({
    address: wethAddress(chainId),
    abi: wethAbi,
    functionName: "balanceOf",
    args: [account],
  });
}

export function WrapEth() {
  const { address, chain } = useAccount();
  const [amount, setAmount] = useState("0.01");
  const { writeContract, data: hash, isPending, error, reset } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  const weth = chain ? WETH_BY_CHAIN_ID[chain.id as WethChainId] : undefined;

  const { data: balance, refetch } = useReadContract({
    address: weth,
    abi: wethAbi,
    functionName: "balanceOf",
    args: address && weth ? [address] : undefined,
  });

  // wagmi does not refresh this read when the wrap confirms.
  useEffect(() => {
    if (isSuccess) refetch();
  }, [isSuccess, refetch]);

  let amountWei: bigint | null = null;
  try {
    amountWei = parseEther(amount || "0");
  } catch {
    amountWei = null;
  }

  const send = (kind: "deposit" | "withdraw") => {
    if (!weth || amountWei === null || amountWei <= 0n) return;
    reset();
    if (kind === "deposit") {
      writeContract({
        address: weth,
        abi: wethAbi,
        functionName: "deposit",
        value: amountWei,
      });
      return;
    }
    writeContract({
      address: weth,
      abi: wethAbi,
      functionName: "withdraw",
      args: [amountWei],
    });
  };

  return (
    <div>
      <h2>Wrap and unwrap ETH</h2>
      <p>
        Chain: {chain?.name ?? "Not connected"} ({chain?.id ?? "none"})
      </p>
      <p>
        WETH: {weth ?? "This chain has no canonical WETH9 in the recipe map"}
      </p>
      <p>
        WETH balance:{" "}
        {balance !== undefined
          ? `${formatEther(balance)} WETH`
          : "Connect a wallet on a supported chain"}
      </p>
      <input
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="Amount in ETH"
      />
      <button
        onClick={() => send("deposit")}
        disabled={isPending || !weth || amountWei === null || amountWei <= 0n}
      >
        {isPending ? "Confirm in wallet..." : "Wrap ETH"}
      </button>
      <button
        onClick={() => send("withdraw")}
        disabled={isPending || !weth || amountWei === null || amountWei <= 0n}
      >
        Unwrap WETH
      </button>
      {isConfirming && <p>Waiting for confirmation...</p>}
      {isSuccess && <p>Confirmed: {hash}</p>}
      {error && <p>Error: {error.message}</p>}
    </div>
  );
}

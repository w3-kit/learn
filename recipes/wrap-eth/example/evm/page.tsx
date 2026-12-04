"use client";

import { useEffect, useState } from "react";
import {
  createConfig,
  http,
  WagmiProvider,
  useAccount,
  useConnect,
  useReadContract,
  useSwitchChain,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { arbitrum, base, mainnet, optimism, sepolia } from "wagmi/chains";
import { injected } from "wagmi/connectors";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { formatEther, parseEther } from "viem";

const config = createConfig({
  chains: [mainnet, optimism, base, arbitrum, sepolia],
  connectors: [injected()],
  transports: {
    [mainnet.id]: http(),
    [optimism.id]: http(),
    [base.id]: http(),
    [arbitrum.id]: http(),
    [sepolia.id]: http(),
  },
});

const queryClient = new QueryClient();

const wethAbi = [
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

const WETH_BY_CHAIN_ID: Record<number, `0x${string}`> = {
  [mainnet.id]: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  [optimism.id]: "0x4200000000000000000000000000000000000006",
  [base.id]: "0x4200000000000000000000000000000000000006",
  [arbitrum.id]: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
  [sepolia.id]: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14",
};

function WrapUI() {
  const { address, chain, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { chains, switchChain, isPending: isSwitching } = useSwitchChain();
  const [amount, setAmount] = useState("0.01");
  const { writeContract, data: hash, isPending, error, reset } = useWriteContract();
  const { isLoading: isConfirming, isSuccess } = useWaitForTransactionReceipt({ hash });

  const weth = chain ? WETH_BY_CHAIN_ID[chain.id] : undefined;
  const { data: balance, refetch } = useReadContract({
    address: weth,
    abi: wethAbi,
    functionName: "balanceOf",
    args: address && weth ? [address] : undefined,
  });

  useEffect(() => {
    if (isSuccess) refetch();
  }, [isSuccess, refetch]);

  if (!isConnected) {
    return (
      <div style={{ padding: "2rem", fontFamily: "monospace" }}>
        <h2>Wrap ETH (EVM)</h2>
        {connectors.map((connector) => (
          <button
            key={connector.uid}
            onClick={() => connect({ connector })}
            style={{ display: "block", margin: "0.5rem 0", padding: "0.5rem 1rem", cursor: "pointer" }}
          >
            {connector.name}
          </button>
        ))}
      </div>
    );
  }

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
      writeContract({ address: weth, abi: wethAbi, functionName: "deposit", value: amountWei });
      return;
    }
    writeContract({ address: weth, abi: wethAbi, functionName: "withdraw", args: [amountWei] });
  };

  return (
    <div style={{ padding: "2rem", fontFamily: "monospace" }}>
      <h2>Wrap ETH (EVM)</h2>
      <p>
        <strong>Address:</strong> {address}
      </p>
      <p>
        <strong>Chain:</strong> {chain?.name} ({chain?.id})
      </p>
      <p>
        <strong>WETH:</strong> {weth ?? "Unsupported chain"}
      </p>
      <p>
        <strong>WETH balance:</strong> {balance !== undefined ? formatEther(balance) : "..."}
      </p>
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", margin: "1rem 0" }}>
        {chains.map((c) => (
          <button
            key={c.id}
            onClick={() => switchChain({ chainId: c.id })}
            disabled={isSwitching || c.id === chain?.id}
          >
            {c.name}
          </button>
        ))}
      </div>
      <input
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        style={{ padding: "0.5rem", fontFamily: "monospace" }}
      />
      <button
        onClick={() => send("deposit")}
        disabled={isPending || !weth || amountWei === null || amountWei <= 0n}
      >
        {isPending ? "Confirm in wallet..." : "Wrap"}
      </button>
      <button
        onClick={() => send("withdraw")}
        disabled={isPending || !weth || amountWei === null || amountWei <= 0n}
      >
        Unwrap
      </button>
      {isConfirming && <p>Waiting for confirmation...</p>}
      {isSuccess && <p>Confirmed: {hash}</p>}
      {error && <p>Error: {error.message}</p>}
    </div>
  );
}

export default function WrapEthPage() {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <WrapUI />
      </QueryClientProvider>
    </WagmiProvider>
  );
}

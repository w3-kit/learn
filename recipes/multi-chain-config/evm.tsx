"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { createPublicClient, fallback, http, type Chain, type PublicClient } from "viem";
import { arbitrum, base, baseSepolia, mainnet, optimism, sepolia } from "viem/chains";
import {
  chainsForEnv,
  requireChainConfig,
  rpcUrlsFor,
  type AppEnv,
  type SupportedChainId,
} from "./config";

const VIEM_CHAINS: Record<SupportedChainId, Chain> = {
  [mainnet.id]: mainnet,
  [optimism.id]: optimism,
  [base.id]: base,
  [arbitrum.id]: arbitrum,
  [sepolia.id]: sepolia,
  [baseSepolia.id]: baseSepolia,
};

// ★ rank: false keeps the first URL as the primary. viem only moves to the
//    next URL when the request throws. Ranking would reorder them by latency.
export function clientFor(
  chainId: number,
  env: Record<string, string | undefined> = {},
): PublicClient {
  const config = requireChainConfig(chainId);
  const chain = VIEM_CHAINS[config.chainId];
  const rpcUrls = rpcUrlsFor(chainId, env);
  return createPublicClient({
    chain,
    transport: fallback(
      rpcUrls.map((url) => http(url)),
      { rank: false },
    ),
  });
}

export function ChainConfigPanel() {
  const { chain } = useAccount();
  const [env, setEnv] = useState<AppEnv>("production");
  const [blockNumber, setBlockNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const selected = chain ? tryConfig(chain.id) : null;
  const allowed = new Set<number>(chainsForEnv(env));

  async function readBlock() {
    if (!chain) return;
    setPending(true);
    setError(null);
    setBlockNumber(null);
    try {
      const client = clientFor(chain.id);
      const number = await client.getBlockNumber();
      setBlockNumber(number.toString());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <h2>Chain configuration</h2>
      <label>
        Environment{" "}
        <select value={env} onChange={(e) => setEnv(e.target.value as AppEnv)}>
          <option value="development">development</option>
          <option value="staging">staging</option>
          <option value="production">production</option>
        </select>
      </label>
      <p>Chains for {env}: {chainsForEnv(env).join(", ")}</p>
      <p>
        Connected: {chain ? `${chain.name} (${chain.id})` : "not connected"}
      </p>
      {chain && !allowed.has(chain.id) && (
        <p>This chain is outside the {env} allowlist.</p>
      )}
      {selected && selected.ok && (
        <div>
          <p>WETH: {selected.config.weth}</p>
          <p>Primary RPC: {selected.config.rpcUrls[0]}</p>
          <p>Fallback RPC: {selected.config.rpcUrls.slice(1).join(", ") || "none"}</p>
          <button onClick={readBlock} disabled={pending}>
            {pending ? "Reading..." : "Read latest block"}
          </button>
        </div>
      )}
      {selected && !selected.ok && <p>Error: {selected.message}</p>}
      {blockNumber && <p>Block: {blockNumber}</p>}
      {error && <p>Error: {error}</p>}
    </div>
  );
}

function tryConfig(chainId: number) {
  try {
    return { ok: true as const, config: requireChainConfig(chainId) };
  } catch (err) {
    return { ok: false as const, message: err instanceof Error ? err.message : String(err) };
  }
}

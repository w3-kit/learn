"use client";

import { useState } from "react";
import { useAccount } from "wagmi";
import { chainsForEnv, requireChainConfig, type AppEnv } from "./config";
import { clientFor } from "./client";

export function ChainConfigPanel() {
  const { chainId } = useAccount();
  const [env, setEnv] = useState<AppEnv>("production");
  const [blockNumber, setBlockNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const selected = typeof chainId === "number" ? tryConfig(chainId) : null;
  const allowed = new Set<number>(chainsForEnv(env));

  async function readBlock() {
    if (typeof chainId !== "number") return;
    setPending(true);
    setError(null);
    setBlockNumber(null);
    try {
      const client = clientFor(chainId);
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
      <p>Connected chain id: {chainId ?? "not connected"}</p>
      {typeof chainId === "number" && !allowed.has(chainId) && (
        <p>
          This chain is outside the {env} allowlist. Check chainsForEnv before you sign.
        </p>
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

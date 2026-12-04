"use client";

import { useState } from "react";
import { SUPPORTED_CHAIN_IDS, requireChainConfig } from "../../config";
import { clientFor } from "../../client";

export default function MultiChainConfigPage() {
  const [chainId, setChainId] = useState<number>(SUPPORTED_CHAIN_IDS[0]);
  const [blockNumber, setBlockNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const selected = (() => {
    try {
      return { ok: true as const, config: requireChainConfig(chainId) };
    } catch (err) {
      return { ok: false as const, message: err instanceof Error ? err.message : String(err) };
    }
  })();

  async function readBlock() {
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
    <div style={{ padding: "2rem", fontFamily: "monospace" }}>
      <h2>Multi-chain configuration</h2>
      <label>
        Chain{" "}
        <select
          value={chainId}
          onChange={(e) => {
            setChainId(Number(e.target.value));
            setBlockNumber(null);
            setError(null);
          }}
        >
          {SUPPORTED_CHAIN_IDS.map((id) => {
            const config = requireChainConfig(id);
            return (
              <option key={id} value={id}>
                {config.name} ({id})
              </option>
            );
          })}
        </select>
      </label>
      {selected.ok && (
        <div style={{ marginTop: "1rem" }}>
          <p>WETH: {selected.config.weth}</p>
          <p>Primary: {selected.config.rpcUrls[0]}</p>
          <p>Fallback: {selected.config.rpcUrls.slice(1).join(", ")}</p>
          <button onClick={readBlock} disabled={pending}>
            {pending ? "Reading..." : "Read latest block"}
          </button>
        </div>
      )}
      {blockNumber && <p>Block: {blockNumber}</p>}
      {error && <p>Error: {error}</p>}
    </div>
  );
}

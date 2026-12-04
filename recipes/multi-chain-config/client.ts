import { createPublicClient, fallback, http, type Chain, type PublicClient } from "viem";
import { arbitrum, base, baseSepolia, mainnet, optimism, sepolia } from "viem/chains";
import { requireChainConfig, rpcUrlsFor, type SupportedChainId } from "./config";

// Server module. Import clientFor from here in a route or a script.
// A client component cannot read RPC_URL_* from process.env.

const VIEM_CHAINS: Record<SupportedChainId, Chain> = {
  [mainnet.id]: mainnet,
  [optimism.id]: optimism,
  [base.id]: base,
  [arbitrum.id]: arbitrum,
  [sepolia.id]: sepolia,
  [baseSepolia.id]: baseSepolia,
};

// ★ rank: false keeps the first URL as the primary. viem moves to the next
//    URL only when the request throws. It does not broadcast in parallel.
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

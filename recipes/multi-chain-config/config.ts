// Chain ids are the keys on purpose. A string name ("mainnet", "eth") drifts.
// The number is what the wallet and the RPC agree on.

export const SUPPORTED_CHAIN_IDS = [1, 10, 8453, 42161, 11155111, 84532] as const;

export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];

export type AppEnv = "development" | "staging" | "production";

// WETH9 whose deposit() wraps that chain's native ETH.
// Checked with name(), symbol(), and deposit() on 2026-12-04.
// Sepolia uses Uniswap's deployment. Base and Base Sepolia share the OP Stack
// predeploy address. The storage behind that address is different on each chain.
export const WETH_ADDRESS: Record<SupportedChainId, `0x${string}`> = {
  1: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
  10: "0x4200000000000000000000000000000000000006",
  8453: "0x4200000000000000000000000000000000000006",
  42161: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
  11155111: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14",
  84532: "0x4200000000000000000000000000000000000006",
};

// First URL is the primary. The rest are used only when the primary errors.
// Each pair answered eth_chainId with this chain's id on 2026-12-04.
export const RPC_URLS: Record<SupportedChainId, readonly [string, ...string[]]> = {
  1: ["https://ethereum-rpc.publicnode.com", "https://cloudflare-eth.com"],
  10: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"],
  8453: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
  42161: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"],
  11155111: ["https://ethereum-sepolia-rpc.publicnode.com", "https://rpc.sepolia.ethpandaops.io"],
  84532: ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org"],
};

const CHAIN_NAMES: Record<SupportedChainId, string> = {
  1: "Ethereum",
  10: "Optimism",
  8453: "Base",
  42161: "Arbitrum One",
  11155111: "Sepolia",
  84532: "Base Sepolia",
};

export function isSupportedChainId(chainId: number): chainId is SupportedChainId {
  return (SUPPORTED_CHAIN_IDS as readonly number[]).includes(chainId);
}

export interface ChainConfig {
  chainId: SupportedChainId;
  name: string;
  weth: `0x${string}`;
  rpcUrls: readonly [string, ...string[]];
}

// ★ Fail immediately. A missing address should throw here, not inside a swap.
export function requireChainConfig(chainId: number): ChainConfig {
  if (!isSupportedChainId(chainId)) {
    throw new Error(
      `No configuration for chain ${chainId}. Add it to WETH_ADDRESS and RPC_URLS together.`,
    );
  }
  const weth = WETH_ADDRESS[chainId];
  const rpcUrls = RPC_URLS[chainId];
  if (!weth) throw new Error(`Missing WETH address for chain ${chainId}`);
  if (!rpcUrls || rpcUrls.length === 0) {
    throw new Error(`Missing RPC URL for chain ${chainId}`);
  }
  return { chainId, name: CHAIN_NAMES[chainId], weth, rpcUrls };
}

// development: Ethereum Sepolia.
// staging: Base Sepolia, so an L2 testnet is what you hit before mainnet.
// production: Ethereum, Optimism, Base, Arbitrum One.
export function chainsForEnv(env: AppEnv): SupportedChainId[] {
  if (env === "development") return [11155111];
  if (env === "staging") return [84532];
  return [1, 10, 8453, 42161];
}

// Comma-separated override, for example RPC_URL_1=https://a.example,https://b.example
export function rpcOverrideFromEnv(
  env: Record<string, string | undefined>,
  chainId: SupportedChainId,
): readonly [string, ...string[]] | undefined {
  const raw = env[`RPC_URL_${chainId}`];
  if (!raw) return undefined;
  const urls = raw
    .split(",")
    .map((url) => url.trim())
    .filter((url) => url.length > 0);
  if (urls.length === 0) return undefined;
  return urls as [string, ...string[]];
}

export function rpcUrlsFor(
  chainId: number,
  env: Record<string, string | undefined> = {},
): readonly [string, ...string[]] {
  const config = requireChainConfig(chainId);
  return rpcOverrideFromEnv(env, config.chainId) ?? config.rpcUrls;
}

# Multi-chain configuration

## A chain id is the name that does not drift

Every EVM network has a number. Ethereum mainnet is 1. Optimism is 10.
Base is 8453. Arbitrum One is 42161. Sepolia is 11155111. Base Sepolia is 84532. Wallets, RPCs, and block explorers all use that number. A string
like `"mainnet"` or `"eth"` means a different thing in every codebase.

When a user connects, `useAccount().chainId` is that number. `chain` is
only set when the id is in your wagmi config, so a wallet on an unlisted
chain looks disconnected if you read `chain` alone. Key the config by
`chainId`. If the key is missing, stop. Do not guess Ethereum.

```ts
import { requireChainConfig } from "./config";

const { weth, rpcUrls } = requireChainConfig(chainId);
```

`requireChainConfig` throws for an unknown id, for a missing WETH address,
and for an empty RPC list. The TypeScript type `SupportedChainId` makes
the same demand at compile time: `WETH_ADDRESS` and `RPC_URLS` are
`Record<SupportedChainId, ...>`, so adding `137` to the id list and
forgetting the address is a type error.

## Why the address changes

A contract address is an account on one chain. Deploying the same bytecode
on Base creates a new account with new storage. The ETH locked in Base
WETH is Base's native ETH. It is not a balance on Ethereum, even when the
address text matches.

OP Stack chains reserve `0x4200000000000000000000000000000000000006` for
WETH9. Optimism, Base, and Base Sepolia all use it. That is a predeploy,
not a single global contract. A transaction aimed at that address on
Ethereum does not land on Base. It lands on whatever code, if any, sits at
that account on Ethereum.

Some tokens reuse the symbol WETH without being a wrapper for the gas
token. Polygon PoS WETH at `0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619` is
bridged ETH. `deposit()` reverts, and it does not wrap POL. This registry
only lists contracts where `deposit()` wraps the chain's native ETH, and
where `name()` and `symbol()` came back as Wrapped Ether and WETH on
2026-12-04.

Sepolia has two of those contracts. This map uses
`0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14`, the one current Uniswap
deployments use. An older Sepolia WETH9 at
`0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9` is a different token. Pools
do not treat them as interchangeable.

The same shape holds for every other contract you ship. Your vault on
Base is not your vault on Arbitrum. A router address copied from a
mainnet tutorial will point at an empty account, or at someone else's
code, on an L2. One map, keyed by chain id, is the fix.

## The landscape you are actually configuring

A multi-chain app is usually one of these:

- Ethereum plus a few L2s that settle to it (Optimism, Base, Arbitrum).
  Users bridge assets between them. Addresses differ. The account that
  holds the wallet is the same hex string on each, which makes the wrong
  address easy to miss.
- A testnet pair for each of those, used by `development` and `staging`.
  Sepolia ETH is not mainnet ETH. Base Sepolia ETH is not Base ETH.
- A chain you do not support. The wallet can be on it anyway. The config
  throws, and the UI says so, instead of building a call with no address.

`chainsForEnv` is the second list. `development` is Sepolia.
`staging` is Base Sepolia, so the last stop before production is an L2
testnet with the same WETH predeploy address as Base. `production` is
Ethereum, Optimism, Base, and Arbitrum One. The panel flags a connected
chain id that is in the address map but outside the current environment.
That warning is not a lock. Call `chainsForEnv(env)` and refuse to sign
when the connected id is missing from the result.

## RPC URLs fail one at a time

A chain id does not tell you which server to ask. You pick an RPC URL, and
that server can time out, rate-limit you, or return a stale head. The
recipe keeps two URLs per chain. `clientFor` passes them to viem:

```ts
import { fallback, http, createPublicClient } from "viem";

fallback([http(primary), http(secondary)], { rank: false });
```

With `rank: false`, viem sends the request to the first URL. If that call
throws, it tries the next. It does not broadcast in parallel. If the
primary accepts the transaction and then the response times out, the
fallback says the transaction is already known or the nonce is too low.
The caller sees an error for a transaction that already landed. Check the
transaction hash before you sign again. Reordering is what `rank: true`
does, and it is the wrong default when you pay for the first URL and keep
the second as a spare.

User-rejected requests and execution reverts are not failover cases. viem
throws those instead of trying the next URL, so a revert on the primary
does not get replayed against the fallback and surprise you with a
different error.

Replace the public URLs in production:

```ts
import { clientFor } from "./client";

// Server or script. A browser bundle does not contain RPC_URL_*.
const client = clientFor(chainId, process.env);
```

`RPC_URL_8453=https://base-main.example,https://base-backup.example`
replaces both Base URLs. An empty value leaves the committed list in
place. The committed list is public infrastructure that answered
`eth_chainId` correctly on 2026-12-04. Treat it as a default for local
reading, not as the endpoint your users depend on.

## What you extend

Add a contract by adding a field, not a new lookup style.

```ts
export const USDC_ADDRESS: Record<SupportedChainId, `0x${string}`> = {
  1: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
  // every other SupportedChainId, or the file does not typecheck
};
```

Read it through the same `requireChainConfig` path, or a sibling that
throws the same way. A `Map<string, string>` hides a typo until the
transaction is in the wallet. The record type hides it until compile.

Keep chain-specific behavior next to the address when the call itself
changes. An L2 fee, a different function name, or a token that only exists
on one chain is data in this object, not a chain of `if (chainId === 8453)`
spread through the app. The `if` should be one function that reads the
config and returns.

## References

- Chain ids used above are the ones viem ships on `mainnet`, `optimism`,
  `base`, `arbitrum`, `sepolia`, and `baseSepolia`.
- OP Stack WETH predeploy: `0x4200000000000000000000000000000000000006`.
- viem fallback transport, including `rank` defaulting to false:
  https://github.com/wevm/viem/blob/main/src/clients/transports/fallback.ts
- Calls such as WETH `deposit` and `withdraw` should take the address from
  this map. This recipe does not send those transactions.

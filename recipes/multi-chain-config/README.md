# Multi-chain configuration

One codebase, a typed address and RPC list per chain id.

## What this does

The Uniswap router, WETH, and your own contracts are different accounts on
Ethereum, Optimism, Base, and Arbitrum. This recipe keeps those addresses
and the RPC URLs next to the chain id, and it throws if a chain you are
about to use is missing from the map.

The sample registry is WETH9 on six chains, plus two RPC URLs for each.
Swap in the rest of your contracts the same way: one field on the config,
filled in for every chain id in the union.

## Chains

| Chain        | Chain ID | Role in this recipe                                       |
| ------------ | -------- | --------------------------------------------------------- |
| Ethereum     | 1        | Production                                                |
| Optimism     | 10       | Production. WETH is the OP Stack predeploy                |
| Base         | 8453     | Production. Same predeploy address as Optimism, new state |
| Arbitrum One | 42161    | Production                                                |
| Sepolia      | 11155111 | `development`                                             |
| Base Sepolia | 84532    | `staging`                                                 |

`chainsForEnv` returns that split. A connected wallet on Ethereum while the
app is in `development` is reported as outside the allowlist. The read
still works if the chain is in the map. The allowlist is how you stop a
staging build from signing a mainnet transaction.

## RPC fallback

`clientFor` builds a viem public client with `fallback([...urls], { rank: false })`.
The first URL is the one that serves traffic. The next URL runs only when
the request throws. viem's default is already `rank: false`. The flag is
set in the recipe so a later default does not start racing your endpoints.

Public URLs in `config.ts` answered `eth_chainId` with the matching id on
2026-12-04. They are fine for a lesson and a bad primary for production.
Set `RPC_URL_<chainId>` to a comma-separated list to replace them:

```ts
clientFor(1, process.env); // reads RPC_URL_1 when it is set
```

## Security notes

- Look addresses up by chain id. `0x4200...0006` is WETH on Base and on Optimism. On Ethereum that account is not Base's WETH.
- A token named WETH is not always a wrapper. Polygon's bridged WETH does not wrap POL, so it is not in this map.
- Fail in `requireChainConfig` before you build a transaction. A missing address that becomes `undefined` gets sent as a transfer to the zero address by some call builders.
- Public RPCs can log your queries and can go away. Production overrides belong in the environment, not in the committed file.
- The allowlist and the address map are different checks. A chain can be in the map and still be forbidden in the current environment.

## Files

- `config.ts`: chain ids, WETH addresses, RPC URLs, environment allowlist
- `evm.tsx`: viem client with ordered RPC fallback, and a small panel
- `example/evm/page.tsx`: pick a chain and read its latest block
- `multi-chain-config.learn.md`: why the addresses differ, and how chain ids work

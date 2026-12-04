# Wrap ETH

Wrap native ETH into WETH, unwrap it back, and read the WETH balance.

## What this does

Native ETH sits on the account. It is not an ERC-20, so a contract that only
knows `transfer`, `approve`, and `balanceOf` cannot hold it. WETH9 is a
contract that locks ETH and mints an ERC-20 for the same amount. Uniswap,
Aave, and most other DeFi pools speak that ERC-20.

This recipe calls `deposit` to wrap, `withdraw` to unwrap, and `balanceOf` to
read the balance. The address map covers chains where that `deposit` wraps
the chain's own native ETH.

## Where WETH lives

| Chain        | Chain ID | WETH9                                        | What `deposit` does |
| ------------ | -------- | -------------------------------------------- | ------------------- |
| Ethereum     | 1        | `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2` | Wraps ETH           |
| Optimism     | 10       | `0x4200000000000000000000000000000000000006` | Wraps ETH           |
| Base         | 8453     | `0x4200000000000000000000000000000000000006` | Wraps ETH           |
| Arbitrum One | 42161    | `0x82aF49447D8a07e3bd95BD0d56f35241523fBab1` | Wraps ETH           |
| Sepolia      | 11155111 | `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14` | Wraps Sepolia ETH   |

Optimism and Base share the OP Stack predeploy address. The storage is
per chain. Arbitrum's contract is an aeWETH proxy: `deposit` and `withdraw`
match WETH9, and the bytecode does not. Sepolia also has an older WETH9 at
`0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9`. Some L1 gateways use that one.
This recipe uses the Uniswap Sepolia deployment so a testnet swap lines up
with current Uniswap addresses.

Polygon PoS WETH at `0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619` is bridged
ETH from Ethereum. `deposit()` reverts there. It does not wrap POL.

## When you can skip the wrap

Routers that accept native ETH wrap inside the same transaction. Uniswap V2
`swapExactETHForTokens` and the Universal Router's ETH paths do this. Aave's
WETH gateway can supply native ETH. If the call you are about to make has an
ETH-specific function, use it. If the pool only has `token` arguments, wrap
first.

## Gas

A plain ETH transfer costs 21,000 gas. On 2026-12-04, `eth_estimateGas`
against mainnet WETH9 for 0.001 ETH returned:

- first `deposit`, from an address whose WETH balance was 0: 45,418 gas
- later `deposit`, from an address that already held WETH: 28,284 gas
- `withdraw` from an account that already held WETH: 38,966 gas

The first wrap writes a storage slot from zero to nonzero, so it costs more
than twice a plain transfer. A later wrap only updates that slot. The
unwrap also sends ETH back to the caller. Prices move with the base fee.
The gas units are the stable comparison.

## Security notes

- Look the address up by chain id. The Optimism address on Ethereum mainnet is an empty account.
- `withdraw` burns the caller's own WETH. It does not pull WETH through an allowance.
- Sending WETH to the WETH contract with `transfer` does not unwrap it. Those tokens are stuck. `withdraw` pays the caller, and the contract never calls `withdraw` on its own balance.
- On WETH9, a plain ETH transfer to the contract hits the fallback and wraps. Prefer an explicit `deposit` so the wallet shows the method.
- Confirm `name()` is `Wrapped Ether`, `symbol()` is `WETH`, and `decimals()` is 18 before you send a large amount to an address you did not get from this map.

## Files

- `evm.tsx`: wrap, unwrap, balance, and the chain address map (wagmi + viem)
- `example/evm/page.tsx`: runnable page with wallet connection
- `wrap-eth.learn.md`: why ETH is not an ERC-20, and how WETH9 actually works

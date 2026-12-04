# Wrap ETH

## ETH is not an ERC-20

Every Ethereum account has a native balance. The protocol updates it when a
transaction pays gas or sends value. There is no contract behind that
balance, so there is no `approve`, no `transferFrom`, and no `Transfer` log
a pool can subscribe to.

ERC-20 put those three things in a contract:

```solidity
mapping(address => uint256) public balanceOf;
mapping(address => mapping(address => uint256)) public allowance;

function transfer(address to, uint256 amount) external returns (bool);
function approve(address spender, uint256 amount) external returns (bool);
function transferFrom(address from, address to, uint256 amount) external returns (bool);
```

A Uniswap pair holds two ERC-20 balances and moves them with `transferFrom`.
It cannot hold "the native balance" in that mapping. The fix that stuck is
WETH: a contract that keeps the ETH and hands you an ERC-20 claim for the
same number of wei.

One WETH is one ETH. The rate is not a market. It is the contract's
accounting. WETH9's `totalSupply()` returns the ETH balance of the contract,
including ETH that was force-sent. That can be larger than the sum of
`balanceOf`. Only the `balanceOf` sum can be withdrawn.

## The WETH9 contract

The contract people mean by "WETH" on Ethereum mainnet is WETH9, deployed in
December 2017 at `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2`. The surface
you need is small:

```solidity
function deposit() public payable {
    balanceOf[msg.sender] += msg.value;
    emit Deposit(msg.sender, msg.value);
}

function withdraw(uint256 wad) public {
    require(balanceOf[msg.sender] >= wad);
    balanceOf[msg.sender] -= wad;
    payable(msg.sender).transfer(wad);
    emit Withdrawal(msg.sender, wad);
}

receive() external payable {
    deposit();
}
```

The real WETH9 source is older Solidity (`function()` as the fallback, and
`msg.sender.transfer`), and the mainnet contract is that deployment. The
shape is the same.

`deposit` adds `msg.value` to the caller's WETH balance. The ETH stays in
the contract. `withdraw` subtracts the caller's balance and sends that much
ETH back. The fallback means a raw ETH transfer to the contract also wraps.
That is convenient and also how people wrap by accident.

`wad` is wei. Pass `parseEther("0.1")` for 0.1 ETH. Passing `1` unwraps
1 wei.

## What does not unwrap

`transfer` of WETH to the WETH contract is an ERC-20 move. The contract's
own `balanceOf` goes up. Nobody's ETH comes out, because `withdraw` pays
`msg.sender`, and the contract never calls `withdraw` on that balance.
Those tokens are permanently stuck.

To get ETH back, the address that holds the WETH calls `withdraw`. There is
no permit and no allowance in that step. If a router holds the WETH, the
router has to be the one that unwraps, or it has to send the WETH back to
you first.

## One address per chain

WETH is not a single contract with a global address. Each chain that wants
a wrapper deploys one, or bakes one in as a predeploy. The bytecode can
match. The storage does not. WETH on Base is a claim on Base's ETH, not on
mainnet ETH.

| Chain        | Address                                      | Kind                                      |
| ------------ | -------------------------------------------- | ----------------------------------------- |
| Ethereum     | `0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2` | Original WETH9                            |
| Optimism     | `0x4200000000000000000000000000000000000006` | OP Stack predeploy                        |
| Base         | `0x4200000000000000000000000000000000000006` | OP Stack predeploy                        |
| Arbitrum One | `0x82aF49447D8a07e3bd95BD0d56f35241523fBab1` | aeWETH (WETH9-compatible)                 |
| Sepolia      | `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14` | WETH9 used by current Uniswap deployments |

Arbitrum's address is a proxy. Its EIP-1967 implementation slot points at
aeWETH. `deposit` and `withdraw` match WETH9, so the calls in this recipe
work. The bytecode is not the 2017 WETH9 deployment.

Optimism and Base both use `0x4200...0006` because the OP Stack reserves that
slot. Sending a transaction to that address on Ethereum mainnet does not
reach Base's WETH. It reaches whatever bytecode, if any, sits at that
account on Ethereum.

Sepolia has two live WETH9 contracts. Both answer `Wrapped Ether` / `WETH`
and both accept `deposit()`:

- `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14`, the one Uniswap's Sepolia
  deployment uses. This recipe maps chain id 11155111 to it.
- `0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9`, an older deployment that
  some bridges still point at, including Arbitrum's Sepolia L1 gateway docs.

They are separate tokens. WETH from one does not satisfy a pool that wants
the other. Read the pool's token address. Do not assume "Sepolia WETH".

Some tokens named WETH are bridged claims on mainnet WETH, not a local
wrapper:

- Polygon PoS `0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619` reports
  `Wrapped Ether` and 18 decimals, and `deposit()` reverts. It does not wrap
  POL. You get that token by bridging ETH, not by depositing the gas token.
- BNB Chain `0x2170Ed0880ac9A755fd29B2688956BD959F933F8` is bridged ETH. The
  gas token there is BNB, and the wrapper for BNB is WBNB.

Before you add a chain to the map, call `name()`, `symbol()`, and
`decimals()`, then simulate `deposit()` from a non-zero sender. A token that
only shares the symbol is not something you should wrap into.

## Who wraps for you

You wrap yourself when the next call expects an ERC-20 address and you hold
ETH.

You can skip the separate transaction when the protocol has a native path:

- Uniswap V2 router: `swapExactETHForTokens` calls `deposit` on WETH, then
  transfers that WETH to the pair. The pair does not call `deposit`.
- SwapRouter02 wraps when `tokenIn` is WETH and the transaction sends ETH
  as `msg.value`. It does not treat `address(0)` as the token.
- Aave: the WETH gateway contract accepts ETH, wraps, and supplies WETH to
  the pool in one transaction.

A separate wrap is still the right call when you are depositing WETH into a
raw pool, setting an allowance for a contract that has no native helper, or
you want the WETH sitting in the wallet for later. Two transactions cost
more gas and two signatures. One bundled transaction is easier to get wrong
if you copy the value field and forget it.

## Gas, compared with a transfer

A native ETH transfer is 21,000 gas when the recipient already exists.

On 2026-12-04, `eth_estimateGas` against mainnet WETH9 for 0.001 ETH returned
45,418 gas for a first `deposit` (the sender's WETH balance was 0) and
28,284 gas for a later `deposit` (the sender already held WETH). `withdraw`
of 0.001 ETH from an account that already held WETH returned 38,966 gas.
The first wrap costs more because the balance slot goes from zero to
nonzero. `withdraw` also sends ETH back to the caller.

Those figures are a snapshot of the gas schedule, not a quote. L2s add a
data fee for posting the transaction to Ethereum. A first wrap is a bit
over twice a plain transfer. A later wrap is cheaper. If a router will wrap
for you, a separate wrap transaction is wasted gas.

## Checking the contract from TypeScript

```ts
import { createPublicClient, http } from "viem";
import { mainnet } from "viem/chains";
import { wethAddress } from "./evm";

const publicClient = createPublicClient({
  chain: mainnet,
  transport: http(),
});

const weth = wethAddress(mainnet.id);
const tokenAbi = [
  {
    name: "name",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "symbol",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "string" }],
  },
  {
    name: "decimals",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint8" }],
  },
] as const;

const [name, symbol, decimals] = await Promise.all([
  publicClient.readContract({
    address: weth,
    abi: tokenAbi,
    functionName: "name",
  }),
  publicClient.readContract({
    address: weth,
    abi: tokenAbi,
    functionName: "symbol",
  }),
  publicClient.readContract({
    address: weth,
    abi: tokenAbi,
    functionName: "decimals",
  }),
]);

// name === "Wrapped Ether", symbol === "WETH", decimals === 18
```

A script that already has a wallet client then calls
`wrapEth(walletClient, publicClient, parseEther("0.01"))`. The React
component in `evm.tsx` sends the same `deposit` through wagmi.

In the recipe, `wrapEth` and `unwrapEth` take a viem wallet client and a
public client. The React component does the same calls through wagmi once a
wallet is connected. Both paths use `wethAddress(chainId)`, which throws if
the chain is missing from the map. Falling through to the mainnet address
on the wrong chain is how funds get sent to an empty account.

## References

- WETH9 source and mainnet deployment notes: the contract verified on
  Etherscan as WETH9.
- Optimism's description of the predeploy and the "do not transfer WETH back
  to the contract" warning: Optimism help center, "What is ETH? WETH?"
- Uniswap's Sepolia deployment uses
  `0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14`.
- The addresses in `evm.tsx` were checked on 2026-12-04 with `name()`,
  `symbol()`, `decimals()`, and a `deposit()` call on public RPCs.

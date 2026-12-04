"use client";

import { useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider, WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-wallets";
import "@solana/wallet-adapter-react-ui/styles.css";
import { TokenVesting } from "../../solana";

/**
 * The recipe program id is the contracts localnet id.
 * Run the validator from `solana/vesting` and point the wallet at the same cluster.
 */
const LOCALNET = "http://127.0.0.1:8899";

export default function TokenVestingPage() {
  const wallets = useMemo(() => [new PhantomWalletAdapter()], []);

  return (
    <ConnectionProvider endpoint={LOCALNET}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <div style={{ padding: "2rem", fontFamily: "monospace" }}>
            <h2>Token vesting (Solana)</h2>
            <p>Localnet endpoint {LOCALNET}. Deploy `solana/vesting` before creating a schedule.</p>
            <WalletMultiButton />
            <TokenVesting />
          </div>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

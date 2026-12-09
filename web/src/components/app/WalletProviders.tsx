"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { clusterApiUrl } from "@solana/web3.js";
import type { Session } from "@/lib/auth/types";
import { AuthProvider } from "./AuthProvider";

/**
 * Phantom, Solflare and Backpack all implement the Wallet Standard, so the
 * adapter discovers them from the browser with no per-wallet adapter packages.
 * The connection is only required by the provider; sign-in never sends a
 * transaction or reads the chain from the browser.
 */
const ENDPOINT = clusterApiUrl("mainnet-beta");
const WALLETS: never[] = [];

export function WalletProviders({
  initialSession,
  children,
}: {
  initialSession: Session | null;
  children: React.ReactNode;
}) {
  return (
    <ConnectionProvider endpoint={ENDPOINT}>
      <WalletProvider wallets={WALLETS} autoConnect localStorageKey="skeptic.wallet">
        <AuthProvider initialSession={initialSession}>{children}</AuthProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

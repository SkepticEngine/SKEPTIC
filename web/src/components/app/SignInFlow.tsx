"use client";

import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { useSyncExternalStore } from "react";
import { useAuth } from "./AuthProvider";
import { SUPPORTED_WALLETS, shortAddress } from "./supported-wallets";

const PHASE_LABEL = {
  idle: "Sign message to sign in",
  requesting: "Preparing sign-in request…",
  signing: "Waiting for your wallet…",
  verifying: "Verifying signature…",
  "signing-out": "Signing out…",
} as const;

const noSubscribe = () => () => {};

/**
 * False on the server and during hydration, true once the page runs in the browser.
 * Wallet extensions are only visible in the browser, so "Detected" waits for this:
 * otherwise the server's "Install" link and the browser's "Detected" button differ and
 * React reports a hydration mismatch.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/** Two steps: connect a supported wallet, then sign a plain-text message. */
export function SignInFlow() {
  const { wallets, wallet, publicKey, connecting, select, disconnect } = useWallet();
  const { phase, error, signIn, clearError } = useAuth();
  const hydrated = useHydrated();

  const busy = phase !== "idle";
  const connected = Boolean(publicKey);

  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-col gap-5">
        <li>
          <p className="mb-2 font-mono text-[0.7rem] uppercase tracking-[0.12em] text-faint">
            Step 1 · Connect wallet
          </p>
          {connected && wallet ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-3.5 py-2.5">
              <span className="flex items-center gap-2.5 text-sm">
                {/* eslint-disable-next-line @next/next/no-img-element -- wallet-provided data URI icon */}
                <img src={wallet.adapter.icon} alt="" className="size-5 rounded" />
                {wallet.adapter.name}
                <span className="font-mono text-muted">{shortAddress(publicKey!.toBase58())}</span>
              </span>
              <button
                type="button"
                onClick={() => void disconnect()}
                disabled={busy}
                className="font-mono text-[0.72rem] text-muted underline-offset-4 hover:text-text hover:underline disabled:opacity-50"
              >
                Change wallet
              </button>
            </div>
          ) : (
            <ul className="grid gap-2">
              {SUPPORTED_WALLETS.map((w) => {
                const found = wallets.find((x) => x.adapter.name === w.name);
                const installed =
                  hydrated &&
                  found &&
                  (found.readyState === WalletReadyState.Installed || found.readyState === WalletReadyState.Loadable);
                return (
                  <li key={w.name}>
                    {installed ? (
                      <button
                        type="button"
                        disabled={connecting}
                        onClick={() => {
                          clearError();
                          select(found.adapter.name as WalletName);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-border-strong bg-surface-2 px-3.5 py-2.5 text-left text-sm transition-colors hover:border-muted disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element -- wallet-provided data URI icon */}
                          <img src={found.adapter.icon} alt="" className="size-5 rounded" />
                          {w.name}
                        </span>
                        <span className="font-mono text-[0.7rem] text-[var(--risk-low)]">
                          {connecting && wallet?.adapter.name === w.name ? "Connecting…" : "Detected"}
                        </span>
                      </button>
                    ) : (
                      <a
                        href={w.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex w-full items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-2.5 text-sm text-muted transition-colors hover:border-border-strong hover:text-text"
                      >
                        <span>{w.name}</span>
                        <span className="font-mono text-[0.7rem] text-faint">Not detected · Install ↗</span>
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </li>

        <li>
          <p className="mb-2 font-mono text-[0.7rem] uppercase tracking-[0.12em] text-faint">
            Step 2 · Sign a message
          </p>
          <button
            type="button"
            onClick={() => void signIn()}
            disabled={!connected || busy}
            className="w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {PHASE_LABEL[phase]}
          </button>
          <p className="mt-2 text-[0.8rem] leading-relaxed text-faint">
            Your wallet shows a plain-text message. Signing it proves you own the address. It is not a
            transaction, costs no fee and moves no funds. SKEPTIC never asks for a private key or seed phrase.
          </p>
        </li>
      </ol>

      {error && (
        <p role="alert" className="rounded-lg border border-[var(--risk-high)]/40 bg-[var(--risk-high)]/10 px-3.5 py-2.5 text-sm text-text">
          {error}
        </p>
      )}
    </div>
  );
}

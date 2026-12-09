"use client";

import { useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { SignInFlow } from "./SignInFlow";
import { shortAddress } from "./supported-wallets";

/** Topbar: signed-in address with copy + sign out, or a connect button that opens the sign-in dialog. */
export function WalletChip() {
  const { session, phase, signOut } = useAuth();
  const [copied, setCopied] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  if (session) {
    return (
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-lg border border-border px-3 py-[7px] text-[0.8125rem]">
          <span className="font-mono" title={session.address}>
            {shortAddress(session.address)}
          </span>
          <button
            type="button"
            aria-label="Copy wallet address"
            onClick={() => {
              void navigator.clipboard?.writeText(session.address).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="font-mono text-[0.7rem] text-faint hover:text-text"
          >
            {copied ? "copied" : "copy"}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          disabled={phase === "signing-out"}
          className="rounded-[9px] border border-border-strong px-3.5 py-[7px] text-[0.8125rem] font-semibold transition-colors hover:border-muted disabled:opacity-50"
        >
          {phase === "signing-out" ? "Signing out…" : "Sign out"}
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="rounded-[9px] bg-accent px-3.5 py-[7px] text-[0.8125rem] font-semibold text-white transition-opacity hover:opacity-90"
      >
        Connect wallet
      </button>
      <dialog
        ref={dialog}
        aria-label="Sign in with your wallet"
        className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-border bg-surface p-6 text-text backdrop:bg-black/70"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <h2 className="font-display text-lg font-semibold">Sign in with your wallet</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
            className="text-faint hover:text-text"
          >
            ✕
          </button>
        </div>
        <SignInFlow />
      </dialog>
    </>
  );
}

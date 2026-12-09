"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import type { PublicKey } from "@solana/web3.js";
import { useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@/lib/auth/types";

type Phase = "idle" | "requesting" | "signing" | "verifying" | "signing-out";

type AuthState = {
  session: Session | null;
  phase: Phase;
  error: string | null;
  /** Asks the connected wallet to sign the sign-in message. Never a transaction. */
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = use(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

async function postJson(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.message === "string" ? data.message : `Request failed (${res.status}).`);
  return data;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function describeWalletError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/reject|denied|cancel/i.test(msg)) return "The signature request was declined in the wallet.";
  return msg || "Sign-in failed.";
}

export function AuthProvider({
  initialSession,
  children,
}: {
  initialSession: Session | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { wallet, publicKey, signMessage, disconnect } = useWallet();
  const [session, setSession] = useState<Session | null>(initialSession);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);

  // Keep in sync when the server re-renders with a different cookie (router.refresh()).
  const [prevInitial, setPrevInitial] = useState(initialSession);
  if (prevInitial !== initialSession) {
    setPrevInitial(initialSession);
    setSession(initialSession);
  }

  const signOut = useCallback(async () => {
    setPhase("signing-out");
    setError(null);
    try {
      await postJson("/api/auth/signout");
      setSession(null);
      await disconnect().catch(() => {});
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-out failed.");
    } finally {
      setPhase("idle");
    }
  }, [disconnect, router]);

  const signIn = useCallback(async () => {
    setError(null);
    if (!publicKey) {
      setError("Connect a wallet first.");
      return;
    }
    if (!signMessage) {
      setError("This wallet does not support message signing, which SKEPTIC sign-in requires.");
      return;
    }
    const address = publicKey.toBase58();
    try {
      setPhase("requesting");
      const { message } = (await postJson("/api/auth/nonce", { address })) as { message: string };

      setPhase("signing");
      const signature = await signMessage(new TextEncoder().encode(message));

      setPhase("verifying");
      const data = (await postJson("/api/auth/verify", { address, signature: toBase64(signature) })) as {
        session: Session;
      };
      setSession(data.session);
      router.refresh();
    } catch (e) {
      setError(describeWalletError(e));
    } finally {
      setPhase("idle");
    }
  }, [publicKey, signMessage, router]);

  // If the user switches to a different account in the wallet, the old session
  // no longer matches what they see. End it rather than show a stale address.
  // Listens to the adapter's connect event, which also fires on account change.
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    const adapter = wallet?.adapter;
    if (!adapter) return;
    const onConnect = (pk: PublicKey) => {
      const current = sessionRef.current;
      if (current && pk.toBase58() !== current.address) void signOut();
    };
    adapter.on("connect", onConnect);
    if (adapter.publicKey) onConnect(adapter.publicKey);
    return () => {
      adapter.off("connect", onConnect);
    };
  }, [wallet, signOut]);

  const value = useMemo<AuthState>(
    () => ({ session, phase, error, signIn, signOut, clearError: () => setError(null) }),
    [session, phase, error, signIn, signOut],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

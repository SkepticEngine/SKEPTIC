import { Suspense } from "react";
import { SignInFlow } from "@/components/app/SignInFlow";
import { getSession } from "@/lib/auth/session";

/**
 * These pages read the session on every request, so they cannot be part of a static
 * shell: opt out of instant-navigation validation (the guide's recommendation for
 * session-gated routes with Cache Components).
 */
export const instant = false;

/** Server-side gate: children render only with a valid signed session cookie. */
export default function SignedInLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="text-faint">Checking session…</p>}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (session) return children;
  return (
    <section className="mx-auto mt-10 max-w-md rounded-2xl border border-border bg-surface p-6">
      <h1 className="font-display text-xl font-semibold">Sign in to continue</h1>
      <p className="mb-6 mt-2 text-sm text-muted">This page requires a wallet sign-in.</p>
      <SignInFlow />
    </section>
  );
}

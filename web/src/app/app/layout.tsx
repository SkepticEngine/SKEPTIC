import { Suspense } from "react";
import { AppShell } from "@/components/app/AppShell";
import { WalletProviders } from "@/components/app/WalletProviders";
import { getSession } from "@/lib/auth/session";

/**
 * /app shell. Pages that need sign-in live in the (signed-in) route group,
 * whose layout gates them. Pages placed directly under app/app/ (e.g. a future
 * free-scan Investigate page) get the shell without the gate.
 */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <Suspense fallback={<div className="min-h-svh" aria-busy="true" />}>
      <AppRoot>{children}</AppRoot>
    </Suspense>
  );
}

async function AppRoot({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  return (
    <WalletProviders initialSession={session}>
      <AppShell>{children}</AppShell>
    </WalletProviders>
  );
}

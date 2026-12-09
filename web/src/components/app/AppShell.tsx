"use client";

import { useEffect, useState } from "react";
import { AccessProvider } from "@/components/access/AccessProvider";
import { CreditChip } from "@/components/access/CreditChip";
import { PanelScrollbars } from "./PanelScrollbars";
import { Sidebar } from "./Sidebar";
import { SocialLinks } from "./SocialLinks";
import { WalletChip } from "./WalletChip";

/**
 * Sidebar + topbar (DESIGN-BRIEF §4, app-investigate.html).
 * The topbar shows the chain, the tier and credit balance, and the wallet.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  // Arriving from the prologue's Enter SKEPTIC: the pieces animate in (globals.css);
  // take the class off afterwards so later navigations are instant.
  useEffect(() => {
    const html = document.documentElement;
    if (!html.classList.contains("skeptic-boot")) return;
    const id = setTimeout(() => html.classList.remove("skeptic-boot"), 2200);
    return () => clearTimeout(id);
  }, []);

  return (
    <AccessProvider>
    <div className="min-h-svh md:grid md:h-svh md:grid-cols-[240px_1fr] md:overflow-hidden">
      <PanelScrollbars />
      <aside data-boot="side" className="hidden h-svh overflow-y-auto border-r border-border bg-[#0b0b0b] md:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-label="App navigation">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/70" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-[260px] overflow-y-auto border-r border-border bg-[#0b0b0b]">
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      {/* On md+ the page scrolls inside <main>, so a page can also fill exactly one screen (.fit-screen). */}
      <div className="min-w-0 md:flex md:h-svh md:flex-col">
        <header data-boot="top" style={{ "--boot-delay": "180ms" } as React.CSSProperties} className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-border bg-bg/90 px-4 py-3.5 backdrop-blur sm:px-7">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setOpen(true)}
              className="rounded-lg border border-border px-2.5 py-[7px] text-sm text-muted md:hidden"
            >
              ☰
            </button>
            <span className="hidden whitespace-nowrap font-display text-[0.95rem] text-muted min-[1280px]:inline">The Intelligence Layer for Crypto.</span>
          </div>
          <div className="flex items-center gap-2">
            <SocialLinks />
            <span className="hidden items-center gap-2 rounded-lg border border-border px-3 py-[7px] text-[0.8125rem] text-muted sm:flex">
              <i aria-hidden className="size-2 rounded-full bg-[linear-gradient(135deg,#14F195,#9945FF)]" />
              Solana
            </span>
            <CreditChip />
            <WalletChip />
          </div>
        </header>
        <main className="px-4 pb-10 pt-5 md:pb-4 md:pt-4 sm:px-7 md:min-h-0 md:flex-1 md:overflow-y-auto">
          <div className="mx-auto h-full max-w-[1600px]">{children}</div>
        </main>
      </div>
    </div>
    </AccessProvider>
  );
}

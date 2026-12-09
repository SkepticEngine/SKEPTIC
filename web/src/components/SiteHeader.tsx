import Link from "next/link";
import { Logo } from "./Logo";
import { NAV_LINKS, TOKEN } from "@/lib/content";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-bg/90 backdrop-blur">
      <div className="mx-auto flex h-18 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        <Logo />

        <nav
          aria-label="Main"
          className="hidden items-center gap-1 md:flex"
        >
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-lg px-3 py-2 text-[0.9rem] text-muted transition-colors hover:bg-surface hover:text-text"
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <span
            className="hidden items-center gap-2 rounded-lg border border-border px-3 py-2 font-mono text-[0.72rem] text-faint lg:inline-flex"
            title="The contract address will be published here at launch"
          >
            <span className="text-accent">CA</span>
            {TOKEN.contractAddress ?? "announced at launch"}
          </span>
          <Link
            href="/app"
            className="glow inline-flex items-center gap-2 rounded-lg border border-accent/60 bg-accent-dim px-3.5 py-2 font-mono text-[0.75rem] text-text transition-colors hover:border-accent"
          >
            Open app →
          </Link>
        </div>
      </div>

      {/* Mobile: links scroll horizontally instead of a JS menu */}
      <nav
        aria-label="Main mobile"
        className="flex gap-1 overflow-x-auto border-t border-border px-2 py-1.5 md:hidden"
      >
        {NAV_LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="shrink-0 rounded-lg px-3 py-1.5 text-[0.85rem] text-muted hover:text-text"
          >
            {l.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

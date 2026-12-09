import Link from "next/link";
import { LEGAL_LINKS, NAV_LINKS } from "@/lib/content";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="font-display text-2xl font-semibold tracking-[0.12em]">
            SKEPTIC
          </p>
          <p className="mt-2 max-w-md text-muted">
            Discover earlier. Investigate deeper. Verify what matters.
          </p>
          <p className="mt-6 max-w-xl text-[0.85rem] leading-relaxed text-faint">
            SKEPTIC provides research tools, not financial advice or investment
            signals. A low detected risk does not mean a token is safe. Crypto
            assets are volatile and you can lose money.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap content-start gap-x-6 gap-y-2 md:justify-end">
          <Link href="/" className="text-muted hover:text-text">
            Home
          </Link>
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-muted hover:text-text">
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-5 font-mono text-[0.72rem] text-faint sm:px-6">
          <p>© 2026 SKEPTIC · Built on Solana</p>
          <p className="flex gap-4">
            {LEGAL_LINKS.map((l) => (
              <Link key={l.href} href={l.href} className="hover:text-text">
                {l.label}
              </Link>
            ))}
          </p>
        </div>
      </div>
    </footer>
  );
}

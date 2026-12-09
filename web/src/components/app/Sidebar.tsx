"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UsageCard } from "@/components/access/UsageCard";
import { Logo } from "@/components/Logo";
import { NAV, NavIcon } from "./nav";
import { SocialLinks } from "./SocialLinks";
import { MEMBERSHIP_LINKS } from "@/lib/access/config";
import { LEGAL_LINKS, NAV_LINKS } from "@/lib/content";

const INFO_LINKS = NAV_LINKS.filter((l) => MEMBERSHIP_LINKS || l.href !== "/access");

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col gap-1 px-3.5 py-5">
      <div className="px-2.5 pb-4">
        <Logo />
        {/* On phones the top bar has no room for these: they sit in the menu instead. */}
        {onNavigate && <SocialLinks className="mt-4 flex" />}
      </div>

      <nav aria-label="App" className="flex flex-col gap-1">
        {NAV.map((group) => (
          <div key={group.label} className="flex flex-col gap-1">
            {group.label === "Coming" ? (
              <p className="px-3 pb-1.5 pt-4 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">{group.label}</p>
            ) : (
              <span aria-hidden className="h-1" />
            )}
            {group.items.map((item) => {
              const base =
                "flex items-center gap-3 rounded-[10px] border px-3 py-[10px] text-[0.9rem] whitespace-nowrap transition-colors";
              if (!item.href) {
                return (
                  <span
                    key={item.label}
                    aria-disabled="true"
                    className={`${base} cursor-default border-transparent text-muted opacity-45`}
                  >
                    <NavIcon name={item.icon} />
                    {item.label}
                    {item.soon && (
                      <span className="ml-auto rounded border border-border-strong px-1.5 py-px font-mono text-[0.6rem]">
                        {item.soon}
                      </span>
                    )}
                  </span>
                );
              }
              const active = pathname === item.href || (item.href !== "/app" && pathname.startsWith(`${item.href}/`));
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={`${base} ${
                    active
                      ? "border-accent/35 bg-accent-dim text-text"
                      : "border-transparent text-muted hover:bg-surface hover:text-text"
                  }`}
                >
                  <NavIcon name={item.icon} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* the website's info pages, under the app sections (Access is left out while MEMBERSHIP_LINKS is off) */}
      <nav aria-label="About SKEPTIC" className="px-3 pb-2">
        <p className="pb-1.5 pt-4 font-mono text-[0.625rem] uppercase tracking-[0.14em] text-faint">About</p>
        <div className="flex flex-col items-start gap-1.5 text-[0.82rem] text-muted">
          {INFO_LINKS.map((l) => (
            <Link key={l.href} href={l.href} onClick={onNavigate} className="transition-colors hover:text-text hover:underline">
              {l.label}
            </Link>
          ))}
          <span className="flex gap-3 pt-1 text-[0.72rem] text-faint">
            {LEGAL_LINKS.map((l) => (
              <Link key={l.href} href={l.href} onClick={onNavigate} className="transition-colors hover:text-text hover:underline">
                {l.label}
              </Link>
            ))}
          </span>
        </div>
      </nav>

      <UsageCard onNavigate={onNavigate} />
      <Image
        src="/art/desk.webp"
        alt=""
        width={560}
        height={315}
        className="pointer-events-none -mx-3.5 mt-2 w-[calc(100%+1.75rem)] [@media(max-height:899px)]:hidden max-w-none opacity-80 [mask-image:linear-gradient(to_bottom,transparent,black_35%)]"
      />
    </div>
  );
}

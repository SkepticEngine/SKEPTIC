import { MEMBERSHIP_LINKS } from "@/lib/access/config";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { PageHero } from "@/components/app/PageHero";
import { AddressForm } from "@/components/investigate/AddressForm";
import { getSession } from "@/lib/auth/session";

export const metadata = { title: "Home" };

const TOOLS = [
  { href: "/app/discover", title: "Discover", text: "Newly detected tokens with live market data and utility evidence.", art: "/art/discover-hero.webp" },
  { href: "/app/investigate", title: "Investigate", text: "Risk report for any Solana token: permissions, liquidity, holders, deployer.", art: "/art/investigate-hero.webp" },
  { href: "/app/verify", title: "Verify", text: "Proof of Utility: is there a working product behind the token?", art: "/art/verify-hero.webp" },
  { href: "/app/watchlist", title: "Watchlist", text: "Tokens you keep an eye on, refreshed on demand.", art: "/art/watchlist-hero.webp" },
  { href: "/app/case-files", title: "Case Files", text: "Saved reports, kept exactly as they were.", art: "/art/case-file.webp" },
  { href: MEMBERSHIP_LINKS ? "/app/membership" : null, title: "Membership", text: "Your SKPT tier, allowances and Intelligence Credits.", art: "/art/membership-hero.webp" },
] as const;

/**
 * /app: the SKEPTIC desk. Open to everyone, like Discover, Investigate and Verify;
 * the session details appear only when signed in.
 */
export default function AppHome() {
  return (
    <section className="fit-screen relative isolate">
      <DeskBackground />

      <PageHero background={false} title="Home" art="/art/home-hero.webp" subtitle="Your SKEPTIC desk. Paste a token to investigate it, or open one of the tools below.">
        <AddressForm />
      </PageHero>

      <div className="fit-fill fit-rows grid gap-3.5 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-3">
        {TOOLS.map((t) => {
          const body = (
            <>
              <Image
                src={t.art}
                alt=""
                fill
                sizes="(min-width: 1100px) 33vw, (min-width: 640px) 50vw, 100vw"
                className="-z-10 object-cover opacity-55 transition-[opacity,transform] duration-300 group-hover:scale-[1.03] group-hover:opacity-75"
              />
              <span aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgba(10,10,10,0.95)_0%,rgba(10,10,10,0.6)_45%,rgba(10,10,10,0.1)_100%)]" />
              <span className="block font-display text-[1.1rem] font-semibold">
                {t.title} {t.href && <span className="text-faint transition-colors group-hover:text-accent">→</span>}
              </span>
              <span className="mt-0.5 block max-w-[38ch] font-sans text-[0.82rem] text-muted">{t.text}</span>
            </>
          );
          const cls =
            "relative isolate flex min-h-[150px] flex-col justify-end overflow-hidden rounded-[14px] border border-border bg-surface/70 p-4 backdrop-blur-sm";
          // a tool whose link is switched off (Membership, see MEMBERSHIP_LINKS) shows dimmed, not clickable
          return t.href ? (
            <Link key={t.title} href={t.href} className={`group ${cls} transition-colors hover:border-accent/50`}>
              {body}
            </Link>
          ) : (
            <div key={t.title} aria-disabled="true" className={`${cls} cursor-default opacity-45`}>
              {body}
            </div>
          );
        })}
      </div>

      <Suspense fallback={null}>
        <SessionBox />
      </Suspense>
    </section>
  );
}

/**
 * The desk illustration behind the page, with its lamp flickering. The image box keeps
 * the picture's own proportions while covering the screen (container query units), so
 * the glow, placed in percent of the picture, always sits on the lamp. Reduced motion:
 * the lamp stays lit, no flicker.
 */
function DeskBackground() {
  return (
    <div aria-hidden className="desk-bg pointer-events-none fixed inset-0 -z-10 overflow-hidden md:left-[240px]">
      <div className="desk-bg-frame">
        <Image src="/art/home-desk.webp" alt="" fill priority sizes="100vw" className="object-cover opacity-45" />
        <div className="desk-lamp-glow" />
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_20%,transparent_0%,rgba(10,10,10,0.55)_55%,rgba(10,10,10,0.92)_100%)]" />
    </div>
  );
}

async function SessionBox() {
  const session = await getSession();
  if (!session) return null;
  return (
    <dl className="mt-3.5 flex flex-wrap gap-x-8 gap-y-1 rounded-[12px] border border-border bg-surface/70 px-4 py-2.5 text-[0.78rem] backdrop-blur-sm">
      <div className="flex flex-wrap gap-x-3">
        <dt className="whitespace-nowrap text-muted">Signed in as</dt>
        <dd className="break-all font-mono">{session.address}</dd>
      </div>
      <div className="flex flex-wrap gap-x-3">
        <dt className="whitespace-nowrap text-muted">Session expires</dt>
        <dd className="font-mono">{new Date(session.expiresAt * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</dd>
      </div>
    </dl>
  );
}

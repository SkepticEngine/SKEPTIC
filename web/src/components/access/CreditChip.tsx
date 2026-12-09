"use client";

import Link from "next/link";
import { MEMBERSHIP_LINKS } from "@/lib/access/config";
import { TIER_COLOR, useAccess } from "./AccessProvider";

/** Topbar: tier and credit balance, linking to Membership & Credits. Hidden when signed out. */
export function CreditChip() {
  const { data } = useAccess();
  if (!data?.signedIn || !data.credits) return null;
  const inner = (
    <>
      <span className={`tracking-[0.08em] ${TIER_COLOR[data.tier.id]}`}>{data.tier.id}</span>
      <span className="text-faint">·</span>
      <span className="text-text">{data.credits.balance} SC</span>
    </>
  );
  const cls = "hidden items-center gap-2 rounded-lg border border-border px-3 py-[7px] font-mono text-[0.75rem] text-muted sm:flex";
  if (!MEMBERSHIP_LINKS) return <span className={cls}>{inner}</span>;
  return (
    <Link href="/app/membership" title="Membership & Credits" className={`${cls} transition-colors hover:border-border-strong hover:text-text`}>
      {inner}
    </Link>
  );
}

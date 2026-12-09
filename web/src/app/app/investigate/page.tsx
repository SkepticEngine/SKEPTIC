import { AddressForm } from "@/components/investigate/AddressForm";
import { InvestigateHero } from "@/components/investigate/InvestigateHero";
import { RecentScans } from "@/components/investigate/RecentScans";

export const metadata = { title: "Investigate" };

/** /app/investigate: paste a contract address. Free scans work without sign-in (DESIGN-BRIEF §5). */
export default function InvestigatePage() {
  return (
    <section>
      <InvestigateHero>
        <AddressForm autoFocus />
        <p className="mt-2 font-sans text-[0.75rem] text-faint">
          The report reads the mint, permissions, liquidity, holder concentration, deployer and recent activity from live on-chain and DEX
          data. Basic investigation is free within your daily allowance.
        </p>
      </InvestigateHero>
      <RecentScans />
      <p data-boot style={{ "--boot-delay": "860ms" } as React.CSSProperties} className="mt-8 border-t border-dashed border-border pt-4 font-sans text-[0.75rem] text-faint">
        Reports describe observable facts and detected risk levels, not recommendations. A low detected risk does not mean a token is safe.
      </p>
    </section>
  );
}

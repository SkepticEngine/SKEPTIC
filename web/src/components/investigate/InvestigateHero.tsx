import { PageHero } from "@/components/app/PageHero";

/** The Investigate banner: PageHero with its title, copy and illustration. */
export function InvestigateHero({
  children,
  asHeading = true,
  compact = false,
}: {
  children?: React.ReactNode;
  asHeading?: boolean;
  compact?: boolean;
}) {
  return (
    <PageHero
      title="Investigate"
      art="/art/investigate-hero.webp"
      subtitle="Deep on-chain analysis: permissions, liquidity, holders, the deployer and hidden wallet links, each finding linked to its evidence."
      asHeading={asHeading}
      compact={compact}
    >
      {children}
    </PageHero>
  );
}

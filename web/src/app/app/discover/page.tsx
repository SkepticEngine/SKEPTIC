import { PageHero } from "@/components/app/PageHero";
import { DiscoverFeed } from "@/components/discover/DiscoverFeed";

export const metadata = { title: "Discover" };

/**
 * /app/discover: live feed of recently detected Solana tokens plus the Utility
 * Discovery filter (spec Part 3). Not behind the sign-in gate, like Investigate.
 */
export default function DiscoverPage() {
  return (
    <div className="flex flex-col">
      <PageHero
        title="Discover"
        art="/art/discover-hero.webp"
        subtitle="Find builders before the hype: recently detected Solana tokens with live liquidity, holders, market activity, risk indicators and utility evidence. Listing does not imply endorsement."
      />
      <DiscoverFeed />
    </div>
  );
}

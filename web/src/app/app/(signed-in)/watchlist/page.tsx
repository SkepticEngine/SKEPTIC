import { PageHero } from "@/components/app/PageHero";
import { WatchlistView } from "@/components/saved/WatchlistView";

export const metadata = { title: "Watchlist" };

/** /app/watchlist: tokens the signed-in wallet keeps an eye on (behind the sign-in gate). */
export default function WatchlistPage() {
  return (
    <section>
      <PageHero
        title="Watchlist"
        art="/art/watchlist-hero.webp"
        subtitle="Tokens you are watching. Refresh one by hand to read it again from Solana; the last result stays here. Automated monitoring and alerts come after launch."
      />
      <WatchlistView />
    </section>
  );
}

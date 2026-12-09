import { PageHero } from "@/components/app/PageHero";
import { MembershipView } from "@/components/access/MembershipView";

export const metadata = { title: "Membership & Credits" };

/** /app/membership: SKPT tier, allowance, Intelligence Credits and billing history. */
export default function MembershipPage() {
  return (
    <section>
      <PageHero
        title="Membership"
        art="/art/membership-hero.webp"
        subtitle="Free to start, hold SKPT to unlock more. Your tier sets your allowances and credit discount; premium research uses Intelligence Credits (SC), priced before it runs."
      />
      <div className="max-w-6xl">
        <MembershipView />
      </div>
    </section>
  );
}

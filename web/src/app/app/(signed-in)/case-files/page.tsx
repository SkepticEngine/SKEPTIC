import { PageHero } from "@/components/app/PageHero";
import { CaseFilesView } from "@/components/saved/CaseFilesView";

export const metadata = { title: "Case Files" };

/** /app/case-files: saved Investigate and Proof of Utility reports (behind the sign-in gate). */
export default function CaseFilesPage() {
  return (
    <section>
      <PageHero
        title="Case Files"
        art="/art/case-files-hero.webp"
        subtitle="Your saved research. Every report is kept exactly as it was, so you can reopen it later and compare it with a fresh run."
      />
      <div className="max-w-5xl">
        <CaseFilesView />
      </div>
    </section>
  );
}

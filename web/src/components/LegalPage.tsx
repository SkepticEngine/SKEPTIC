import { Container, PageIntro } from "@/components/PageIntro";

/** Shared layout of /terms and /privacy: numbered sections of plain text. */
export function LegalPage({
  eyebrow,
  title,
  updated,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  /** "6 December 2026" */
  updated: string;
  intro: React.ReactNode;
  sections: { heading: string; body: React.ReactNode }[];
}) {
  return (
    <Container>
      <PageIntro eyebrow={eyebrow} title={title}>
        {intro}
      </PageIntro>
      <p className="-mt-6 mb-10 font-mono text-[0.75rem] text-faint">Last updated: {updated}</p>
      <div className="flex max-w-3xl flex-col gap-9">
        {sections.map((s, i) => (
          <section key={s.heading}>
            <h2 className="font-display text-xl font-semibold">
              <span className="mr-3 font-mono text-[0.9rem] text-accent">{String(i + 1).padStart(2, "0")}</span>
              {s.heading}
            </h2>
            <div className="mt-3 flex flex-col gap-3 text-[0.95rem] leading-relaxed text-muted [&_li]:ml-5 [&_li]:list-disc [&_ul]:flex [&_ul]:flex-col [&_ul]:gap-1.5">
              {s.body}
            </div>
          </section>
        ))}
      </div>
    </Container>
  );
}

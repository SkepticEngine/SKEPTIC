/** Large uppercase page title, short intro line. Used by every sub-page. */
export function PageIntro({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="pb-12 pt-16 sm:pt-24">
      <p className="font-mono text-[0.75rem] uppercase tracking-[0.14em] text-accent">
        {eyebrow}
      </p>
      <h1 className="mt-4 font-display text-[clamp(2.75rem,8vw,6rem)] font-semibold uppercase leading-[0.95] tracking-[0.02em]">
        {title}
      </h1>
      {children ? (
        <div className="mt-6 max-w-2xl font-typewriter text-[1.05rem] text-muted">{children}</div>
      ) : null}
    </div>
  );
}

export function Container({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1100px] px-4 sm:px-6">{children}</div>;
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="font-display text-[1.6rem] font-semibold uppercase tracking-[0.04em]">
      {children}
    </h2>
  );
}

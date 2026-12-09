import Image from "next/image";

/**
 * Banner at the top of every app page (the Investigate template): an uppercase title
 * with a blinking cursor, one line of copy and an illustration fading in from the right.
 * Anything passed as children (a form, a note) sits underneath.
 *
 * `compact`: one row with a small title and the children, the illustration as a faint
 * background (Investigate uses it once a report is open, to keep it on one screen).
 */
export function PageHero({
  title,
  subtitle,
  art,
  children,
  asHeading = true,
  compact = false,
  background = true,
}: {
  title: string;
  subtitle?: React.ReactNode;
  /** Image under /public/art. */
  art: string;
  children?: React.ReactNode;
  asHeading?: boolean;
  compact?: boolean;
  /**
   * The illustration fills the whole banner behind the title (default). False keeps it
   * as a picture on the right (Home, whose desk background shows through the banner).
   */
  background?: boolean;
}) {
  const Title = asHeading ? "h1" : "p";
  const caret = <span aria-hidden className="caret ml-1 inline-block h-[0.14em] w-[0.6em] bg-accent align-baseline" />;

  if (compact)
    return (
      <div className="relative isolate mb-2.5 flex flex-col gap-2 overflow-hidden rounded-[12px] px-0.5 pt-0.5 sm:flex-row sm:items-center sm:gap-5">
        <Image
          src={art}
          alt=""
          width={1000}
          height={563}
          sizes="(min-width: 640px) 420px, 1px"
          className="pointer-events-none absolute -top-10 right-0 -z-10 hidden h-[130px] w-auto max-w-none opacity-35 [mask-image:linear-gradient(to_right,transparent,black_60%)] lg:block"
        />
        <Title className="shrink-0 font-display text-[1.45rem] font-bold uppercase leading-none tracking-[0.02em]">
          {title}
          {caret}
        </Title>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    );

  if (background)
    return (
      <div className="relative mb-5">
        <div className="relative isolate mb-3.5 overflow-hidden rounded-[14px] border border-border px-5 pb-6 pt-5 sm:px-7 sm:pb-7 sm:pt-6">
          {/* The picture spans the whole banner, sharp and undimmed: transparent on the left
              (behind the text), fully visible from the middle to the right edge. */}
          <Image
            src={art}
            alt=""
            fill
            sizes="(min-width: 768px) 80vw, 100vw"
            priority
            data-boot
            style={{ "--boot-delay": "300ms" } as React.CSSProperties}
            className="pointer-events-none -z-20 object-cover object-center [mask-image:linear-gradient(to_right,transparent_0%,transparent_18%,rgba(0,0,0,0.25)_38%,black_70%)] max-sm:opacity-45 max-sm:[mask-image:none]"
          />
          {/* Shade under the text only, so lettering inside an illustration never fights the copy; the right side stays clear. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgba(10,10,10,0.75)_0%,rgba(10,10,10,0.7)_42%,transparent_62%)] max-sm:bg-[rgba(10,10,10,0.35)]"
          />
          {/* A soft shadow keeps the text readable where it runs onto the picture. */}
          <Title data-boot style={{ "--boot-delay": "380ms" } as React.CSSProperties} className="font-display text-[2.1rem] font-bold uppercase leading-none tracking-[0.02em] [text-shadow:0_2px_12px_rgba(0,0,0,0.9)] sm:text-[2.6rem]">
            {title}
            {caret}
          </Title>
          {subtitle && (
            <p data-boot style={{ "--boot-delay": "540ms" } as React.CSSProperties} className="mt-2.5 max-w-[560px] text-[0.95rem] text-muted [text-shadow:0_1px_6px_rgba(0,0,0,1),0_0_14px_rgba(0,0,0,0.9)] sm:max-w-[52%]">
              {subtitle}
            </p>
          )}
        </div>
        <div data-boot style={{ "--boot-delay": "700ms" } as React.CSSProperties}>
          {children}
        </div>
      </div>
    );

  return (
    <div className="relative mb-5">
      <div className="relative isolate overflow-hidden rounded-[14px] px-1 pb-4 pt-2">
        <Image
          src={art}
          alt=""
          width={1000}
          height={563}
          sizes="(min-width: 640px) 420px, 1px"
          priority
          data-boot
          style={{ "--boot-delay": "300ms" } as React.CSSProperties}
          className="pointer-events-none absolute -top-6 right-0 -z-10 hidden h-[190px] w-auto max-w-none object-cover opacity-90 [mask-image:linear-gradient(to_right,transparent,black_45%)] sm:block"
        />
        <Title data-boot style={{ "--boot-delay": "380ms" } as React.CSSProperties} className="font-display text-[2.1rem] font-bold uppercase leading-none tracking-[0.02em] sm:text-[2.6rem]">
          {title}
          {caret}
        </Title>
        {subtitle && (
          <p data-boot style={{ "--boot-delay": "540ms" } as React.CSSProperties} className="mt-2.5 max-w-[560px] text-[0.95rem] text-muted sm:max-w-[52%]">
            {subtitle}
          </p>
        )}
      </div>
      <div data-boot style={{ "--boot-delay": "700ms" } as React.CSSProperties}>
        {children}
      </div>
    </div>
  );
}

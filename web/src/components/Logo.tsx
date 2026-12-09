import Image from "next/image";

/**
 * Brand mark + wordmark. The mark is the supplied logo image (black background);
 * `mix-blend-lighten` lets its black blend into the dark page background.
 * The logo leads to the prologue at /, the way into SKEPTIC. It is a plain link (a full page
 * load), so the prologue always starts from the beginning: a client-side navigation
 * could bring back the kept-alive prologue at the point where it was left.
 */
export function Logo() {
  return (
    // a full page load on purpose (see above), not a client-side <Link>
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a
      href="/"
      aria-label="SKEPTIC: back to the prologue"
      className="flex items-center gap-2.5"
    >
      <Image
        src="/brand/skeptic-mark.jpg"
        alt=""
        width={40}
        height={40}
        priority
        className="size-10 mix-blend-lighten"
      />
      <span className="font-display text-[1.15rem] font-semibold leading-none tracking-[0.14em]">
        SKEPTIC
      </span>
    </a>
  );
}

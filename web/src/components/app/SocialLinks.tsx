/**
 * SKEPTIC's community links in the top bar. Set each URL here; a button without a
 * URL still shows, but is not a link until one is added.
 */
const SOCIAL: { label: string; href: string | null; icon: React.ReactNode }[] = [
  {
    label: "Telegram",
    href: null,
    icon: (
      <path
        fill="currentColor"
        d="M21.9 4.3 18.7 19.4c-.2 1.1-.9 1.3-1.8.8l-4.9-3.6-2.4 2.3c-.3.3-.5.5-1 .5l.4-5 9.1-8.2c.4-.4-.1-.6-.6-.2L6.2 13.1 1.4 11.6c-1-.3-1-1 .2-1.5L20.5 2.8c.9-.3 1.6.2 1.4 1.5Z"
      />
    ),
  },
  {
    label: "X",
    href: "https://x.com/SkepticEngine",
    icon: (
      <path
        fill="currentColor"
        d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5Z"
      />
    ),
  },
  {
    // the public documentation repository; the code itself is private
    label: "GitHub",
    href: "https://github.com/SkepticEngine/SKEPTIC",
    icon: (
      <path
        fill="currentColor"
        d="M12 1.8a10.2 10.2 0 0 0-3.2 19.9c.5.1.7-.2.7-.5v-1.8c-2.8.6-3.4-1.3-3.4-1.3-.5-1.2-1.1-1.5-1.1-1.5-.9-.6.1-.6.1-.6 1 .1 1.6 1 1.6 1 .9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.6-1.4-2.3-.3-4.7-1.1-4.7-5 0-1.1.4-2 1-2.7-.1-.3-.5-1.3.1-2.7 0 0 .9-.3 2.8 1a9.6 9.6 0 0 1 5.1 0c1.9-1.3 2.8-1 2.8-1 .6 1.4.2 2.4.1 2.7.6.7 1 1.6 1 2.7 0 3.9-2.4 4.7-4.7 5 .4.3.7.9.7 1.9v2.8c0 .3.2.6.7.5A10.2 10.2 0 0 0 12 1.8Z"
      />
    ),
  },
];

/** `className` sets where it shows (default: the top bar, from small tablets up). */
export function SocialLinks({ className = "hidden sm:flex" }: { className?: string }) {
  return (
    <div className={`items-center gap-1.5 ${className}`}>
      {SOCIAL.map((s) => {
        const icon = (
          <svg viewBox="0 0 24 24" aria-hidden className="size-[15px]">
            {s.icon}
          </svg>
        );
        const cls =
          "flex size-[34px] items-center justify-center rounded-lg border border-border text-muted transition-colors";
        return s.href ? (
          <a
            key={s.label}
            href={s.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`SKEPTIC on ${s.label}`}
            title={s.label}
            className={`${cls} hover:border-border-strong hover:text-text`}
          >
            {icon}
          </a>
        ) : (
          <span key={s.label} aria-label={s.label} title={s.label} className={cls}>
            {icon}
          </span>
        );
      })}
    </div>
  );
}

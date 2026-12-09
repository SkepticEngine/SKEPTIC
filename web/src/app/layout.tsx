import type { Metadata, Viewport } from "next";
import { Courier_Prime, Inter, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

/** Typewriter face for descriptive paragraphs (see globals.css). */
const courierPrime = Courier_Prime({
  variable: "--font-courier-prime",
  weight: ["400", "700"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "SKEPTIC: The Intelligence Layer for Crypto",
    template: "%s · SKEPTIC",
  },
  description:
    "A research platform for Solana tokens. Discover new projects, investigate on-chain risks, and verify whether the product behind a token actually works.",
};

export const viewport: Viewport = {
  themeColor: "#0e0e0e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable} ${courierPrime.variable}`}
    >
      <body className="flex min-h-svh flex-col">{children}</body>
    </html>
  );
}

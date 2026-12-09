import { Lamp } from "@/components/prologue/Lamp";

export const metadata = {
  title: { absolute: "SKEPTIC · Every token is a case" },
  description: "SKEPTIC: the intelligence layer for crypto. Investigate any Solana token, its deployer, its holders and its product.",
};

/**
 * /: the prologue is the way into SKEPTIC. A desk in the dark, the lamp, today's case
 * read by the five SKEPTIC engines, then the verdict and "Enter SKEPTIC" (the app).
 * Live data comes from /api/prologue/case. The old /prologue address redirects here.
 */
export default function Home() {
  return <Lamp />;
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import type { CaseFile, Exhibit } from "@/lib/prologue/case";
import { Logo } from "../Logo";
import { LampSound } from "./lamp-sound";
import { caseNumber, Dust, humanize, MINT_RE, short } from "./shared";
import "./lamp.css";

/**
 * The prologue (/prologue), framed like a film (letterbox bars).
 *
 *   a desk in the dark, the lamp sputtering (after Véras Fawaz); pull its
 *   chain → the lamp comes on over the desk → title card (after Stanza27) → "Open the
 *   file": push into the wax seal, it cracks → five fast cuts, one per SKEPTIC engine,
 *   each with one real fact about today's token → the verdict stamp → your own case.
 *
 * SKEPTIC's own identity: near-black, red accent, Space Grotesk, mono labels, typewriter
 * for the descriptive lines. Everything factual comes from /api/prologue/case.
 */

type Phase = "dark" | "flicker" | "lit" | "open" | "crack" | "engines" | "verdict";

const TITLE = "Every token is a case";
const DESK = "/prologue/desk.webp";
const PULL_PX = 40;
/** Each engine cut: a base, plus a little per character of its fact (typed at TYPE_MS). */
const CUT_MS = 3600;
const CUT_PER_CHAR = 22;
const CUT_MAX_EXTRA = 2400;
const TYPE_MS = 22;
/** Pause before the fact starts typing. */
const FACT_DELAY_MS = 500;
/** The wax seal on the desk, as a fraction of the desk image. */
const SEAL = { x: 0.723, y: 0.498 };

/** `fx`: where the key object sits across the image (0..1), kept in frame on tall screens. */
type Engine = { id: string; name: string; role: string; img: string; video?: string; fx: number; fact: string };

const firstSentence = (s: string) => s.split(/(?<=\.)\s/)[0];
const factsOf = (ex: Exhibit, labels: string[]) =>
  ex.status === "ok"
    ? ex.facts
        .filter((f) => labels.includes(f.label))
        .map((f) => `${f.label}: ${f.value.replace(/\s*\([^)]*\)/g, "")}`)
        .join(" · ") || ex.headline
    : firstSentence(ex.reason);

function enginesFor(c: CaseFile | null): Engine[] {
  const L = c?.leads;
  return [
    {
      id: "discover",
      name: "Discover",
      role: "Scans every new Solana launch and surfaces the ones worth a look.",
      img: "/prologue/radar.jpg",
      fx: 0.6,
      fact: c ? c.whyPicked : "Today's token came out of the live Discover feed.",
    },
    {
      id: "investigate",
      name: "Investigate",
      role: "Reads the contract, the liquidity and the holders straight from the chain.",
      img: "/prologue/magnifier.jpg",
      fx: 0.42,
      fact: L ? factsOf(L.contract, ["Mint authority", "Freeze authority", "Liquidity"]) : "Mint authority, freeze authority, liquidity: all read on-chain.",
    },
    {
      id: "shadow",
      name: "Shadow Holders",
      role: "Traces who funded the top wallets and finds the clusters hiding behind them.",
      img: "/prologue/wallets-poster.jpg",
      video: "/prologue/wallets.mp4",
      fx: 0.48,
      fact: L ? (L.money.status === "ok" ? L.money.headline.replace(/^POTENTIAL:\s*/, "Potential: ") : firstSentence(L.money.reason)) : "Who funded the top wallets, and are they the same person?",
    },
    {
      id: "devdna",
      name: "Dev DNA",
      role: "Follows the deployer's wallet back through everything it launched before.",
      img: "/prologue/fingerprint.jpg",
      fx: 0.55,
      fact: L ? factsOf(L.builder, ["Deployer", "Other tokens deployed", "First funded by"]) : "The deployer's wallet, and what else it has launched.",
    },
    {
      id: "utility",
      name: "Proof of Utility",
      role: "Tests whether the product behind the token actually works.",
      img: "/prologue/lab-poster.jpg",
      video: "/prologue/lab.mp4",
      fx: 0.48,
      fact: L ? (L.product.status === "ok" ? L.product.headline : firstSentence(L.product.reason)) : "Does the product exist, and does it work?",
    },
  ];
}

function ageText(h: number | null) {
  if (h == null) return null;
  if (h < 1) return "less than an hour";
  if (h < 48) return `${Math.round(h)} hour${Math.round(h) === 1 ? "" : "s"}`;
  return `${Math.round(h / 24)} days`;
}

function Letters({ text, step = 45, delay = 500 }: { text: string; step?: number; delay?: number }) {
  let i = 0;
  return (
    <>
      {text.split(" ").map((w, wi) => (
        <span key={wi} className="lp-word" aria-hidden>
          {[...w].map((ch, ci) => {
            const k = i++;
            return (
              <span key={ci} className="lp-ch" style={{ "--d": `${delay + k * step}ms` } as CSSProperties}>
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </>
  );
}

/** Types `text` while `on`; ticks the sound every few characters. */
function useTyped(text: string, on: boolean, startDelay: number, tick?: () => void, speed = 30) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    let k = 0;
    let id: ReturnType<typeof setInterval> | undefined;
    const start = setTimeout(() => {
      id = setInterval(() => {
        k += 1;
        setN(k);
        if (k % 3 === 0) tick?.();
        if (k >= text.length && id) clearInterval(id);
      }, speed);
    }, startDelay);
    return () => {
      clearTimeout(start);
      if (id) clearInterval(id);
      setN(0);
    };
  }, [text, on, startDelay, tick, speed]);
  return n;
}

export function Lamp() {
  const router = useRouter();
  const sound = useRef<LampSound | null>(null);
  const snd = () => (sound.current ??= new LampSound());
  const [soundOn, setSoundOn] = useState(true);
  const [booting, setBooting] = useState(false);
  const [phase, setPhase] = useState<Phase>("dark");
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<CaseFile | null>(null);
  const [cut, setCut] = useState(0);
  const [ca, setCa] = useState("");
  const [caError, setCaError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cord = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; pull: number; moved: boolean } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const px = useRef(0);
  const py = useRef(0);
  const tick = useCallback(() => sound.current?.tick(), []);

  // The desk waits in the dark until it and today's case are in; preload the engine cuts.
  useEffect(() => {
    let alive = true;
    let left = 2;
    const done = () => {
      left -= 1;
      if (left === 0 && alive) setReady(true);
    };
    const img = new Image();
    img.onload = img.onerror = done;
    img.src = DESK;
    for (const e of enginesFor(null)) new Image().src = e.img;
    fetch("/api/prologue/case")
      .then((r) => (r.ok ? r.json() : null))
      .then((c: CaseFile | null) => alive && c && setData(c))
      .catch(() => {})
      .finally(done);
    const safety = setTimeout(() => alive && setReady(true), 8000);
    const pending = timers.current;
    return () => {
      alive = false;
      clearTimeout(safety);
      pending.forEach(clearTimeout);
    };
  }, []);

  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  const engines = enginesFor(data);
  const engine = engines[Math.min(cut, engines.length - 1)];

  const age = ageText(data?.token.ageHours ?? null);
  const line = data
    ? `Today's file: a Solana token${age ? `, ${age} old` : ""}. Its name is sealed. So is the verdict.`
    : "Today's file is waiting on the desk. The verdict is sealed.";
  const typed = useTyped(line, phase === "lit", 1900, tick);
  const factTyped = useTyped(engine.fact, phase === "engines", FACT_DELAY_MS, tick, TYPE_MS);
  const doneTyping = typed >= line.length;

  function switchOn() {
    if (phase !== "dark" || !ready) return;
    if (soundOn) {
      snd().enable();
      snd().switchOn();
    }
    setPhase("flicker");
    later(() => setPhase("lit"), 1100);
  }

  function openFile() {
    // aim the push and the cracks at the seal on the desk
    // the push pans the seal to the centre, so the cracks start there on every screen
    const b = box.current?.getBoundingClientRect();
    const r = root.current;
    if (b && r) {
      const cx = r.clientWidth / 2;
      const cy = r.clientHeight / 2;
      r.style.setProperty("--panx", `${cx - (b.left + SEAL.x * b.width)}px`);
      r.style.setProperty("--pany", `${cy - (b.top + SEAL.y * b.height)}px`);
      r.style.setProperty("--sx", `${cx}px`);
      r.style.setProperty("--sy", `${cy}px`);
    }
    // only the camera push to the seal: no crack lines, flash or crack sound (owner's choice)
    snd().push();
    setPhase("open");
    later(() => {
      snd().shutter();
      setCut(0);
      setPhase("engines");
    }, 2700);
  }

  function nextCut() {
    if (cut < engines.length - 1) {
      snd().shutter();
      setCut(cut + 1);
    } else {
      snd().stamp();
      setPhase("verdict");
    }
  }

  // Engine cuts advance on their own; a click moves on sooner.
  const autoNext = useEffectEvent(() => nextCut());
  const cutMs = CUT_MS + Math.min(CUT_MAX_EXTRA, engine.fact.length * CUT_PER_CHAR);
  useEffect(() => {
    if (phase !== "engines") return;
    const id = setTimeout(autoNext, cutMs);
    return () => clearTimeout(id);
  }, [phase, cut, cutMs]);

  function replay() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setCut(0);
    setPhase("dark");
    root.current?.focus();
  }

  // Next keeps a visited page alive (hidden) and shows it again with its old state, so
  // coming back (the logo, the back button) would land on the verdict. When the prologue
  // is hidden it rewinds, so it always starts in the dark again.
  useEffect(
    () => () => {
      setCut(0);
      setPhase("dark");
      setBooting(false);
    },
    [],
  );

  /**
   * Enter SKEPTIC: a black screen types "> OPENING CASE FILE…", then the app opens and
   * assembles piece by piece (the `skeptic-boot` class on <html>, see globals.css and
   * AppShell). A modified click (new tab) and reduced motion skip the show.
   */
  function enterApp(e: React.MouseEvent<HTMLAnchorElement>) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    if (booting) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push("/app");
      return;
    }
    setBooting(true);
    if (soundOn) snd().shutter();
    document.documentElement.classList.add("skeptic-boot");
    later(() => router.push("/app"), 1700);
  }

  function toggleSound(e: React.MouseEvent) {
    e.stopPropagation();
    if (soundOn) {
      sound.current?.disable();
      setSoundOn(false);
    } else {
      setSoundOn(true);
      if (phase !== "dark") snd().enable();
    }
  }

  function onMove(e: ReactPointerEvent<HTMLDivElement>) {
    const x = e.clientX / window.innerWidth - 0.5;
    const y = e.clientY / window.innerHeight - 0.5;
    px.current = x;
    py.current = y;
    root.current?.style.setProperty("--mx", x.toFixed(3));
    root.current?.style.setProperty("--my", y.toFixed(3));
  }

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    if (e.target instanceof HTMLInputElement) return;
    if (phase === "dark" && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      switchOn();
    } else if (phase === "engines" && (e.key === "Enter" || e.key === " " || e.key === "ArrowRight")) {
      e.preventDefault();
      nextCut();
    }
  }

  /* the lamp's pull chain: drag it down (or click it) */
  function cordDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, pull: 0, moved: false };
    cord.current?.classList.add("is-held");
  }
  function cordMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const d = drag.current;
    if (!d) return;
    d.pull = Math.max(0, Math.min(80, e.clientY - d.y));
    if (d.pull > 4) d.moved = true;
    cord.current?.style.setProperty("--pull", `${d.pull}px`);
  }
  function cordUp() {
    const d = drag.current;
    drag.current = null;
    cord.current?.classList.remove("is-held");
    cord.current?.style.setProperty("--pull", "0px");
    if (d && (!d.moved || d.pull >= PULL_PX)) switchOn();
  }

  function submitCa(e: React.FormEvent) {
    e.preventDefault();
    const v = ca.trim();
    if (!MINT_RE.test(v)) {
      setCaError("That does not look like a Solana contract address.");
      return;
    }
    setCaError(null);
    router.push(`/app/investigate/${v}`);
  }

  const caseNo = data ? caseNumber(data.day) : null;
  const level = data?.risk?.level ?? null;
  const subject = data ? (data.token.symbol ? `$${data.token.symbol}` : (data.token.name ?? short(data.token.mint))) : null;
  const onDesk = phase === "dark" || phase === "flicker" || phase === "lit" || phase === "open" || phase === "crack";

  return (
    <div
      ref={root}
      tabIndex={0}
      className={`lp-root lp-${phase}`}
      onPointerMove={onMove}
      onClick={phase === "dark" ? switchOn : phase === "engines" ? nextCut : undefined}
      onKeyDown={onKey}
      aria-label={phase === "dark" ? "A desk in the dark. Pull the lamp's chain, or press Enter, to switch on the light." : undefined}
    >
      {/* the desk */}
      {onDesk && (
        <div className="lp-stage" aria-hidden>
          <div ref={box} className="lp-box">
            <div className="lp-cone">
              <Dust px={px} py={py} />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="lp-desk" src={DESK} alt="" />
            <div className="lp-shade" />
            <div className="lp-bulb" />
          </div>
          <div className="lp-box lp-box-ui">
            {phase === "dark" && (
              <div ref={cord} className={`lp-cord${ready ? "" : " is-waiting"}`}>
                <div className="lp-cord-line" />
                <button
                  type="button"
                  className="lp-cord-pull"
                  onPointerDown={cordDown}
                  onPointerMove={cordMove}
                  onPointerUp={cordUp}
                  onPointerCancel={cordUp}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.stopPropagation(), switchOn())}
                  aria-label="Pull the lamp's chain"
                  disabled={!ready}
                />
                <span className="lp-cord-label">{ready ? "Pull" : "Loading evidence…"}</span>
              </div>
            )}
          </div>
        </div>
      )}
      <div className="lp-vignette" aria-hidden />

      {(phase === "lit" || phase === "open") && (
        <section className="lp-title">
          <p className="lp-eyebrow">
            <span className="lp-nowrap">Case No. {caseNo ?? "—"}</span>
            <span className="lp-nowrap"> · Solana</span>
          </p>
          <h1 className="lp-h1" aria-label={TITLE}>
            <Letters text={TITLE} />
          </h1>
          <p className="lp-line" aria-label={line}>
            <span aria-hidden>{line.slice(0, typed)}</span>
            {!doneTyping && <span className="lp-caret lp-caret--inline" aria-hidden />}
          </p>
          <button type="button" className={`lp-btn${doneTyping ? " is-shown" : ""}`} onClick={openFile} disabled={!doneTyping || phase !== "lit"}>
            Open the file
          </button>
        </section>
      )}

      {/* five SKEPTIC engines, one real fact each */}
      {phase === "engines" && (
        <section className="lp-engine" aria-live="polite">
          <div key={engine.id} className="lp-engine-shot" style={{ "--fx": engine.fx } as CSSProperties} aria-hidden>
            {engine.video ? (
              <video src={engine.video} poster={engine.img} autoPlay muted loop playsInline />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={engine.img} alt="" />
            )}
          </div>
          <div key={`${engine.id}-flash`} className="lp-shutter" aria-hidden />
          <div key={`${engine.id}-copy`} className="lp-engine-copy">
            <p className="lp-eyebrow">
              Engine {String(cut + 1).padStart(2, "0")}/{String(engines.length).padStart(2, "0")} · {caseNo ? `Case No. ${caseNo}` : "Today's case"}
            </p>
            <h2 className="lp-engine-name">{engine.name}</h2>
            <p className="lp-engine-role">{engine.role}</p>
            <p className="lp-engine-fact" aria-label={engine.fact}>
              <span className="lp-engine-found" aria-hidden>
                Found ›{" "}
              </span>
              <span aria-hidden>{engine.fact.slice(0, factTyped)}</span>
              <span className="lp-caret lp-caret--inline" aria-hidden />
            </p>
          </div>
          <div className="lp-progress" aria-hidden>
            {engines.map((e, i) => (
              <i key={e.id} className={i < cut ? "is-done" : i === cut ? "is-now" : ""} style={{ "--t": `${CUT_MS + Math.min(CUT_MAX_EXTRA, e.fact.length * CUT_PER_CHAR)}ms` } as CSSProperties} />
            ))}
          </div>
          <p className="lp-engine-hint">Click to skip ›</p>
        </section>
      )}

      {/* the verdict, then your own case */}
      {phase === "verdict" && (
        <section className={`lp-verdict lv-${(level ?? "none").toLowerCase()}`}>
          <p className="lp-eyebrow">Case No. {caseNo ?? "—"}</p>
          <div className="lp-stamp" role="img" aria-label={level ? `${level} detected risk` : "Unrated"}>
            <span className="lp-stamp-level">{level ?? "Unrated"}</span>
            <span className="lp-stamp-sub">{level ? "Detected risk" : "Not enough data"}</span>
          </div>
          {data && (
            <p className="lp-verdict-subject">
              <span className="lp-verdict-name">{subject}</span>
              <span className="lp-verdict-mint">{short(data.token.mint)}</span>
              {data.risk && data.risk.drivers.length > 0 && <span className="lp-verdict-why">Driven by {data.risk.drivers.map(humanize).join(", ")}.</span>}
            </p>
          )}
          <p className="lp-verdict-motto">
            SKEPTIC shows the evidence. <strong>You make the call.</strong>
          </p>
          <form className="lp-ca" onSubmit={submitCa}>
            <input
              value={ca}
              onChange={(e) => (setCa(e.target.value), setCaError(null))}
              placeholder="Paste a Solana contract address"
              spellCheck={false}
              autoComplete="off"
              aria-label="Solana contract address"
              aria-invalid={!!caError}
            />
            <button type="submit" className="lp-btn is-shown">
              Open the case
            </button>
          </form>
          <p className={`lp-ca-error${caError ? " is-shown" : ""}`} role="alert">
            {caError ?? ""}
          </p>
          {/* the way in: the one solid, accent-coloured action on the screen */}
          <Link href="/app" className="lp-enter" onClick={enterApp}>
            <span>Enter SKEPTIC</span>
            <span className="lp-enter-arrow" aria-hidden>
              →
            </span>
          </Link>
          <div className="lp-verdict-foot">
            {data && (
              <Link href={`/app/investigate/${data.token.mint}`} className="lp-link">
                Read today&apos;s full file
              </Link>
            )}
            <button type="button" className="lp-link" onClick={replay}>
              Replay
            </button>
          </div>
        </section>
      )}

      {booting && (
        <div className="lp-boot" role="status" aria-live="polite">
          <p className="lp-boot-text">
            <span className="lp-boot-typed">&gt; OPENING CASE FILE…</span>
            <span className="lp-boot-caret" aria-hidden />
          </p>
        </div>
      )}

      {/* letterbox: the whole prologue is framed like a film */}
      <div className="lp-bars" aria-hidden />
      <div className="lp-grain" aria-hidden />

      <header className="lp-bar">
        {/* the site's own brand mark + wordmark; clicking it leaves the prologue */}
        <span className="lp-logo" onClick={(e) => e.stopPropagation()}>
          <Logo />
        </span>
        <span className="lp-bar-right">
          <button type="button" className="lp-link" onClick={toggleSound} aria-pressed={soundOn} aria-label={`Sound ${soundOn ? "on" : "off"}`}>
            <span className={`lp-eq${soundOn && phase !== "dark" ? " is-on" : ""}`} aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <span className="lp-wide">Sound {soundOn ? "on" : "off"}</span>
          </button>
          <Link href="/app" className="lp-link" onClick={(e) => e.stopPropagation()}>
            Skip intro
          </Link>
        </span>
      </header>

      <footer className="lp-foot" aria-hidden>
        <span>SKEPTIC © 2026 · Solana</span>
        <span className="lp-foot-right">The intelligence layer for crypto</span>
      </footer>
    </div>
  );
}

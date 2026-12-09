"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { useAccess } from "@/components/access/AccessProvider";
import { EVM_CHAIN_IDS, EVM_CHAINS, evmChainNames, evmLink, isEvmAddress, type EvmChainId } from "@/lib/chains";
import type { SiteToken } from "@/lib/investigate/from-website";
import { looksLikeUrl } from "@/lib/investigate/site-input";
import { short, validateAddress } from "./format";

type Found = { host: string; tokens: SiteToken[] };
type EvmMatch = { chain: EvmChainId; address: string; name: string | null; symbol: string | null; liquidityUsd: number };
/** An EVM address found on several chains (pick one), or on none (pick a chain anyway). */
type EvmPick = { address: string; tokens: EvmMatch[] };

const LINK_NOTE: Record<string, { text: string; color: string }> = {
  yes: { text: "The token's profile lists this website", color: "var(--risk-low)" },
  no: { text: "The token's profile lists other websites, not this one", color: "var(--risk-elevated)" },
  none: { text: "The token's profile lists no website", color: "var(--faint)" },
  url: { text: "Read from the link", color: "var(--risk-low)" },
  profile: { text: "Not shown on the site; the token's DexScreener profile lists this site", color: "var(--risk-low)" },
  name: { text: "Not shown on the site; only the token's name matches the site, which does not prove it is theirs", color: "var(--risk-elevated)" },
};

/**
 * Contract address or website input. A CA is checked locally (base58, 32–44 chars) and
 * opened; the API then checks that it is a real token mint. A website link is read only
 * to find the token's contract address (not a Verify check); the tokens found are listed
 * so the user picks which one to investigate.
 */
export function AddressForm({ initial = "", autoFocus = false, compact = false }: { initial?: string; autoFocus?: boolean; compact?: boolean }) {
  const h = compact ? "h-[42px]" : "h-[50px]";
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [searching, setSearching] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [evmPick, setEvmPick] = useState<EvmPick | null>(null);
  const errId = useId();
  // EVM chains (Base, BNB Chain, Ethereum, Polygon, PulseChain, Robinhood Chain, Elysium) only while that feature is switched on
  const { data: access } = useAccess();
  const evmOn = !!access && !("evm" in (access.disabled ?? {}));

  function openEvm(chain: EvmChainId, address: string) {
    setEvmPick(null);
    if (address === initial.toLowerCase() && location.pathname.startsWith(`/app/investigate/${chain}/`)) {
      router.refresh();
      return;
    }
    setPending(true);
    router.push(`/app/investigate/${chain}/${address}`);
  }

  async function lookUpEvm(input: string) {
    setSearching(true);
    setEvmPick(null);
    try {
      const res = await fetch(`/api/investigate/evm-resolve?input=${encodeURIComponent(input)}`, { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as { tokens?: EvmMatch[]; address?: string | null; message?: string } | null;
      if (!res.ok || !body?.tokens) {
        const address = isEvmAddress(input) ? input.toLowerCase() : null;
        setError(body?.message ?? "The chain could not be looked up right now.");
        if (address) setEvmPick({ address, tokens: [] });
      } else if (body.tokens.length === 1) openEvm(body.tokens[0].chain, body.tokens[0].address);
      else if (body.tokens.length > 1 || body.address) setEvmPick({ address: body.address ?? "", tokens: body.tokens });
      else setError("No token found for that link.");
    } catch {
      setError("The chain could not be looked up right now.");
    } finally {
      setSearching(false);
    }
  }

  function open(mint: string) {
    if (mint === initial) {
      router.refresh();
      return;
    }
    setPending(true);
    router.push(`/app/investigate/${mint}`);
  }

  async function lookUp(url: string) {
    setSearching(true);
    setFound(null);
    try {
      const res = await fetch(`/api/investigate/from-site?url=${encodeURIComponent(url)}`, { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as (Found & { message?: string }) | null;
      if (!res.ok || !body?.tokens) setError(body?.message ?? "The website could not be checked right now. Paste the contract address instead.");
      // a token-page link (DexScreener, pump.fun, Birdeye…) names one token: open it like a CA
      else if (body.tokens.length === 1 && body.tokens[0].via === "url") open(body.tokens[0].mint);
      else setFound({ host: body.host, tokens: body.tokens });
    } catch {
      setError("The website could not be checked right now. Paste the contract address instead.");
    } finally {
      setSearching(false);
    }
  }

  function submit(raw: string) {
    const v = raw.trim();
    setFound(null);
    setEvmPick(null);
    if (evmOn && (isEvmAddress(v) || evmLink(v))) {
      setError(null);
      void lookUpEvm(v);
      return;
    }
    if (looksLikeUrl(v)) {
      setError(null);
      void lookUp(v);
      return;
    }
    const problem = validateAddress(v);
    setError(problem);
    if (problem) return;
    open(v);
  }

  async function paste() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      setValue(text);
      setError(null);
      if (text) submit(text);
    } catch {
      setError("The browser did not allow reading the clipboard. Paste with Ctrl+V / ⌘V instead.");
    }
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit(value);
      }}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <label
          className={`flex ${h} flex-1 items-center gap-2.5 rounded-[11px] border bg-surface px-4 transition-shadow focus-within:shadow-[0_0_0_4px_var(--accent-dim)] ${
            error ? "border-[var(--risk-high)]" : "border-border focus-within:border-accent"
          }`}
        >
          <span className="font-mono text-[0.75rem] text-accent" aria-hidden>
            CA
          </span>
          <input
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder={evmOn ? "Paste a CA (Solana or EVM), a token link or a website…" : "Paste a CA, a token link or a project website…"}
            aria-label="Token contract address, token link or project website"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : undefined}
            autoFocus={autoFocus}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent font-mono text-[0.875rem] text-text outline-none placeholder:text-faint"
          />
          <button
            type="button"
            onClick={() => void paste()}
            className="rounded-[6px] border border-border px-2 py-0.5 font-mono text-[0.6875rem] text-faint transition-colors hover:border-muted hover:text-text"
          >
            Paste
          </button>
        </label>
        <button
          type="submit"
          disabled={pending || searching}
          className={`${h} rounded-[9px] bg-accent px-[22px] text-[0.875rem] font-semibold text-white transition-opacity disabled:opacity-60`}
        >
          {pending ? "Opening…" : searching ? "Reading link…" : "Investigate →"}
        </button>
      </div>
      {error && (
        <p id={errId} role="alert" className="mt-2 font-sans text-[0.8125rem] text-[var(--risk-high)]">
          {error}
        </p>
      )}
      {evmPick && (
        <div className="mt-3 rounded-[11px] border border-border bg-surface" aria-live="polite">
          <p className="border-b border-border px-4 py-2.5 font-sans text-[0.8125rem] text-muted">
            {evmPick.tokens.length > 1
              ? `This address is a token on ${evmPick.tokens.length} chains. Pick one:`
              : `DexScreener lists no pool for this address on ${evmChainNames()}. Pick the chain to check it anyway:`}
          </p>
          <ul>
            {(evmPick.tokens.length
              ? evmPick.tokens
              : EVM_CHAIN_IDS.map((chain) => ({ chain, address: evmPick.address, name: null, symbol: null, liquidityUsd: 0 }))
            ).map((t) => (
              <li key={t.chain} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  onClick={() => openEvm(t.chain, t.address)}
                  disabled={pending}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2"
                >
                  <i
                    aria-hidden
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ background: `linear-gradient(135deg,${EVM_CHAINS[t.chain].colors[0]},${EVM_CHAINS[t.chain].colors[1]})` }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-sans text-[0.875rem] font-semibold text-text">
                      {EVM_CHAINS[t.chain].name}
                      {t.symbol && <span className="font-normal text-muted"> · ${t.symbol}</span>}
                    </span>
                    {t.liquidityUsd > 0 && (
                      <span className="block font-mono text-[0.6875rem] text-faint">
                        DEX liquidity ${Math.round(t.liquidityUsd).toLocaleString("en-US")}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-sans text-[0.8125rem] font-semibold text-accent">Investigate →</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {found && (
        <div className="mt-3 rounded-[11px] border border-border bg-surface" aria-live="polite">
          <p className="border-b border-border px-4 py-2.5 font-sans text-[0.8125rem] text-muted">
            {found.tokens.length === 1 ? "Token" : `${found.tokens.length} tokens`} for{" "}
            <b className="font-semibold text-text">{found.host}</b>. Pick one to investigate; this only looks up the
            contract address, it does not check the product.
          </p>
          <ul>
            {found.tokens.map((t) => {
              const note =
                t.via === "url"
                  ? LINK_NOTE.url
                  : t.via === "profile"
                  ? LINK_NOTE.profile
                  : t.via === "name"
                    ? LINK_NOTE.name
                    : LINK_NOTE[t.linkedBack === true ? "yes" : t.linkedBack === false ? "no" : "none"];
              return (
                <li key={t.mint} className="border-b border-border last:border-b-0">
                  <button
                    type="button"
                    onClick={() => open(t.mint)}
                    disabled={pending}
                    className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-surface-2 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-sans text-[0.875rem] font-semibold text-text">
                        {t.symbol ? `$${t.symbol}` : "Unknown token"}
                        {t.name && <span className="font-normal text-muted"> · {t.name}</span>}
                      </span>
                      <span className="block font-mono text-[0.6875rem] text-faint">{short(t.mint, 6, 6)}</span>
                      <span className="block font-sans text-[0.75rem]" style={{ color: note.color }}>
                        {note.text}
                      </span>
                    </span>
                    <span className="shrink-0 font-sans text-[0.8125rem] font-semibold text-accent">Investigate →</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </form>
  );
}

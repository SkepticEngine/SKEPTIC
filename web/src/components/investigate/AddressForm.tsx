"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { useAccess } from "@/components/access/AccessProvider";
import { EVM_CHAIN_IDS, EVM_CHAINS, evmChainNames, isEvmAddress, type EvmChainId } from "@/lib/chains";
import { validateAddress } from "./format";

type EvmMatch = { chain: EvmChainId; address: string; name: string | null; symbol: string | null; liquidityUsd: number };
/** An EVM address found on several chains (pick one), or on none (pick a chain anyway). */
type EvmPick = { address: string; tokens: EvmMatch[] };

/** "https://…", "dexscreener.com/solana/…", "jup.ag": a link or a website, which Investigate does not take. */
const looksLikeLink = (v: string) =>
  v.includes("/") || /^[a-z][a-z0-9+.-]*:/i.test(v) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(v);

/**
 * Contract address input. A Solana mint is checked locally (base58, 32–44 chars) and
 * opened; the API then checks that it is a real token mint. While EVM chains are on, a 0x
 * address is looked up to find its chain (one → open it, several or none → the person
 * picks). Links and websites are refused: the person pastes the CA itself.
 */
export function AddressForm({ initial = "", autoFocus = false, compact = false }: { initial?: string; autoFocus?: boolean; compact?: boolean }) {
  const h = compact ? "h-[42px]" : "h-[50px]";
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [searching, setSearching] = useState(false);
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
    const address = input.toLowerCase();
    setSearching(true);
    setEvmPick(null);
    try {
      const res = await fetch(`/api/investigate/evm-resolve?input=${encodeURIComponent(address)}`, { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as { tokens?: EvmMatch[]; address?: string | null; message?: string } | null;
      if (!res.ok || !body?.tokens) {
        setError(body?.message ?? "The chain could not be looked up right now.");
        setEvmPick({ address, tokens: [] });
      } else if (body.tokens.length === 1) openEvm(body.tokens[0].chain, body.tokens[0].address);
      else setEvmPick({ address: body.address ?? address, tokens: body.tokens });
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

  function submit(raw: string) {
    const v = raw.trim();
    setEvmPick(null);
    if (v && !/\s/.test(v) && looksLikeLink(v)) {
      setError("Links and websites are not accepted. Paste the token's contract address (CA).");
      return;
    }
    if (isEvmAddress(v)) {
      if (!evmOn) {
        setError("Only Solana tokens can be checked right now. Paste a Solana contract address.");
        return;
      }
      setError(null);
      void lookUpEvm(v);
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
            placeholder={evmOn ? "Paste a contract address (Solana or EVM 0x…)" : "Paste a Solana contract address…"}
            aria-label="Token contract address"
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
          {pending ? "Opening…" : searching ? "Finding chain…" : "Investigate →"}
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
    </form>
  );
}

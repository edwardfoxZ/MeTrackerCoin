"use client";

import { Search, TrendingUp, Wallet, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "./ui/button";

interface Props {
  query: string;
  onQueryChange: (q: string) => void;
  onSubmit: () => void;
}

export function Header({ query, onQueryChange, onSubmit }: Props) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        e.key === "/" &&
        !/INPUT|TEXTAREA|SELECT/.test(target.tagName) &&
        !document.querySelector('[role="dialog"]')
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-neon/30 bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <a
          href="/"
          className="flex items-center gap-2 text-xl font-extrabold tracking-tight"
        >
          <TrendingUp
            aria-hidden
            className="h-7 w-7 text-neon drop-shadow-[0_0_8px_#ff2d8a]"
            strokeWidth={2.75}
          />
          <span>
            Meme<span className="text-neon">Tracker</span>
          </span>
        </a>

        <form
          role="search"
          className="relative order-last w-full md:order-none md:mx-auto md:w-auto md:max-w-2xl md:flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
            input.current?.blur();
          }}
        >
          <Search
            aria-hidden
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted"
          />
          <input
            ref={input}
            type="text"
            enterKeyHint="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && onQueryChange("")}
            placeholder="Search token, address, or symbol..."
            aria-label="Search token, address, or symbol"
            maxLength={100}
            autoComplete="off"
            spellCheck={false}
            className="h-11 w-full rounded-xl border border-neon/50 bg-surface pl-12 pr-11 text-base shadow-neon-sm outline-none placeholder:text-muted focus:border-neon focus:shadow-neon sm:text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                onQueryChange("");
                input.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </form>

        <span
          title="Wallet connection is not part of this version"
          className="ml-auto md:ml-0"
        >
          <Button disabled>
            <Wallet className="h-4 w-4" />
            <span className="hidden sm:inline">Connect Wallet</span>
            <span className="sm:hidden">Wallet</span>
            <span className="rounded bg-black/20 px-1 text-[10px] uppercase">
              soon
            </span>
          </Button>
        </span>
      </div>
    </header>
  );
}

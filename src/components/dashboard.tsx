"use client";

import { Flame, FlaskConical, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApi } from "@/hooks/use-api";
import { useDebounce } from "@/hooks/use-debounce";
import {
  countActiveFilters,
  DEFAULT_FILTERS,
  filtersToSearchParams,
  matchesFilters,
  sortTokens,
  type Filters,
  type SortKey,
} from "@/lib/filters";
import type { DiscoverResponse, SearchResponse, Token } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FiltersPanel } from "./filters-panel";
import { Header } from "./header";
import { MatchCarousel } from "./match-carousel";
import { EmptyState, ErrorState, GRID, GridSkeleton } from "./states";
import { TokenCard } from "./token-card";
import { TokenDetail, type TokenRef } from "./token-detail";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
import { Select } from "./ui/select";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "popularity", label: "Popularity" },
  { value: "volume", label: "24h volume" },
  { value: "change", label: "24h change" },
  { value: "marketCap", label: "Market cap" },
  { value: "liquidity", label: "Liquidity" },
  { value: "newest", label: "Newest" },
];

const PAGE = 24;

/** `?token=chain:address` makes the detail view linkable and closable with the back button. */
function useSelectedToken() {
  const [selected, setSelected] = useState<TokenRef | null>(null);
  const pushed = useRef(false);

  useEffect(() => {
    const read = () => {
      const raw = new URLSearchParams(window.location.search).get("token");
      const at = raw?.indexOf(":") ?? -1;
      setSelected(
        raw && at > 0
          ? { chainId: raw.slice(0, at), address: raw.slice(at + 1) }
          : null,
      );
    };
    const onPop = () => {
      pushed.current = false;
      read();
    };
    read();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const open = useCallback((t: TokenRef) => {
    const url = new URL(window.location.href);
    url.searchParams.set("token", `${t.chainId}:${t.address}`);
    window.history.pushState(null, "", url);
    pushed.current = true;
    setSelected({ chainId: t.chainId, address: t.address });
  }, []);

  const close = useCallback(() => {
    setSelected(null);
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      const url = new URL(window.location.href);
      url.searchParams.delete("token");
      window.history.replaceState(null, "", url);
    }
  }, []);

  return { selected, open, close };
}

export function Dashboard() {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<SortKey>("popularity");
  const [limit, setLimit] = useState(PAGE);
  const [demo, setDemo] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const { selected, open, close } = useSelectedToken();
  const results = useRef<HTMLElement>(null);

  const trimmed = query.trim();
  const debounced = useDebounce(trimmed, 350);
  const searching = trimmed.length > 0;

  const filterQuery = filtersToSearchParams(filters).toString();
  const discoverParams = new URLSearchParams(filterQuery);
  if (demo) discoverParams.set("demo", "1");
  const searchParams = new URLSearchParams(filterQuery);
  if (searching && debounced) searchParams.set("q", debounced);
  if (demo) searchParams.set("demo", "1");

  const discover = useApi<DiscoverResponse>(
    `/api/discover${discoverParams.size ? `?${discoverParams}` : ""}`,
    60_000,
  );
  const search = useApi<SearchResponse>(
    searching && debounced ? `/api/search?${searchParams}` : null,
  );

  const active = searching ? search : discover;
  const pending =
    searching && (debounced !== trimmed || (search.loading && !search.data));
  const loading = pending || (active.loading && !active.data);
  const source = active.data?.source ?? discover.data?.source;
  const isDemo = source === "mock";

  const all = useMemo<Token[]>(() => active.data?.tokens ?? [], [active.data]);
  const visible = useMemo(
    () => sortTokens(
      active.data?.filtering ? all : all.filter((token) => matchesFilters(token, filters)),
      sort,
    ),
    [active.data, all, filters, sort],
  );
  const chains = useMemo(
    () =>
      [
        ...new Set(
          [...(discover.data?.availableChains ?? discover.data?.tokens.map((token) => token.chainId) ?? []), ...all.map((token) => token.chainId)],
        ),
      ].sort(),
    [discover.data, all],
  );
  const activeCount = countActiveFilters(filters);

  useEffect(() => setLimit(PAGE), [debounced, filters, sort]);

  const selectedToken = useMemo(() => {
    if (!selected) return null;
    const pool = [
      ...(search.data?.tokens ?? []),
      ...(discover.data?.tokens ?? []),
    ];
    return (
      pool.find(
        (t) => t.chainId === selected.chainId && t.address === selected.address,
      ) ?? null
    );
  }, [selected, search.data, discover.data]);

  const apply = (f: Filters) => {
    setFilters(f);
    setDrawerOpen(false);
  };

  return (
    <>
      <Header
        query={query}
        onQueryChange={setQuery}
        onSubmit={() => results.current?.scrollIntoView({ behavior: "smooth" })}
      />

      <main className="mx-auto max-w-[1600px] px-4 pb-16 pt-5 sm:px-6">
        {isDemo && (
          <div
            role="status"
            className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-warn/50 bg-warn/10 px-4 py-2.5 text-sm text-warn"
          >
            <FlaskConical aria-hidden className="h-4 w-4" />
            <strong>Demo data.</strong> These prices and stats are invented. Do
            not trade on them.
            {demo && (
              <Button
                variant="outline"
                size="sm"
                className="ml-auto"
                onClick={() => setDemo(false)}
              >
                Back to live
              </Button>
            )}
          </div>
        )}

        {!searching && (
          <>
            {!(discover.error && !discover.data) && (
              <>
                <MatchCarousel
                  matches={discover.data?.matches ?? []}
                  loading={!discover.data}
                  engine={discover.data?.matchEngine ?? "heuristic"}
                  onSelect={open}
                />
                <hr className="my-6 h-px border-0 bg-neon shadow-neon-sm" />
              </>
            )}
          </>
        )}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17.5rem]">
          <section
            ref={results}
            aria-labelledby="grid-title"
            className="min-w-0 scroll-mt-36 md:scroll-mt-24"
          >
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <h2
                id="grid-title"
                className="flex min-w-0 items-center gap-2 text-xl font-bold sm:text-2xl"
              >
                <Flame aria-hidden className="h-6 w-6 shrink-0 text-neon" />
                <span className="truncate">
                  {searching
                    ? `Results for “${trimmed}”`
                    : "Trending Meme Tokens"}
                </span>
              </h2>
              {!searching && discover.data && !isDemo && (
                <span
                  title={`Updated ${new Date(discover.data.updatedAt).toLocaleTimeString()}`}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold",
                    discover.error
                      ? "bg-warn/15 text-warn"
                      : "bg-neon/15 text-neon",
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full bg-current",
                      !discover.error && "animate-pulse",
                    )}
                  />
                  {discover.error ? "Stale" : "Live"}
                </span>
              )}
              <div className="ml-auto flex w-full gap-2 sm:w-auto">
                <Dialog open={drawerOpen} onOpenChange={setDrawerOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="lg:hidden">
                      <SlidersHorizontal className="h-4 w-4" />
                      Filters{activeCount ? ` (${activeCount})` : ""}
                    </Button>
                  </DialogTrigger>
                  <DialogContent side="right" aria-describedby={undefined}>
                    <FiltersPanel
                      applied={filters}
                      chains={chains}
                      onApply={apply}
                      heading={<DialogTitle>Filters</DialogTitle>}
                    />
                    <DialogDescription className="sr-only">
                      Narrow the token list.
                    </DialogDescription>
                  </DialogContent>
                </Dialog>
                <Select
                  label="Sort by"
                  prefix="Sort by:"
                  value={sort}
                  onValueChange={setSort}
                  options={SORT_OPTIONS}
                  className="min-w-0 flex-1 sm:w-56"
                />
              </div>
            </div>

            {active.data && (
              <p aria-live="polite" className="mb-3 text-xs text-muted">
                Showing {Math.min(limit, visible.length)} of {visible.length}
                {active.data.filtering && active.data.filtering.totalBefore > visible.length &&
                  ` (${active.data.filtering.totalBefore - visible.length} hidden by filters)`}
                {searching &&
                  ". Tickers are not unique: check the address before trusting a match."}
                {!searching &&
                  !isDemo &&
                  ". Includes pinned majors, DexScreener feeds."}
              </p>
            )}
            {active.data?.filtering?.riskScan.requested && (
              <p className="mb-3 rounded-lg border border-warn/30 bg-warn/5 px-3 py-2 text-xs text-warn">
                The risk filter uses known signals only. Of {active.data.filtering.riskScan.candidates} candidates, {active.data.filtering.riskScan.scanned} were scanned; provider data was available for {active.data.filtering.riskScan.withProviderData}. {active.data.filtering.riskScan.withoutProviderData} returned no provider data and {active.data.filtering.riskScan.notScanned} exceeded the scan cap. Unknown does not mean safe.
              </p>
            )}
            {active.error && active.data && (
              <p className="mb-3 text-xs text-warn">
                Refresh failed: {active.error}
              </p>
            )}
            {!searching && discover.data?.partial && !discover.data.filtering?.riskScan.requested && (
              <p className="mb-3 text-xs text-warn">
                Some market data sources did not respond. This list may be incomplete.
              </p>
            )}

            {loading ? (
              <GridSkeleton />
            ) : active.error && !active.data ? (
              <ErrorState
                message={active.error}
                onRetry={active.reload}
                onDemo={demo ? undefined : () => setDemo(true)}
              />
            ) : !all.length ? (
              <EmptyState
                title={active.data?.filtering?.totalBefore ? "No tokens match these filters" : searching ? "No tokens found" : "Nothing to show yet"}
                body={
                  active.data?.filtering?.totalBefore
                    ? "Loosen a range or reset filters to see more tokens."
                    : searching
                      ? "Try a different symbol or name, or paste the full token address."
                      : "The data source returned no tokens."
                }
                action={
                  searching
                    ? { label: "Clear search", onClick: () => setQuery("") }
                    : { label: "Refresh", onClick: discover.reload }
                }
              />
            ) : !visible.length ? (
              <EmptyState
                title="No tokens match these filters"
                body="Loosen a range or reset to see everything again."
                action={{
                  label: "Reset filters",
                  onClick: () => setFilters(DEFAULT_FILTERS),
                }}
              />
            ) : (
              <>
                <ul className={GRID}>
                  {visible.slice(0, limit).map((t) => (
                    <li key={t.id}>
                      <TokenCard token={t} onSelect={open} />
                    </li>
                  ))}
                </ul>
                {visible.length > limit && (
                  <div className="mt-5 text-center">
                    <Button
                      variant="outline"
                      onClick={() => setLimit((l) => l + PAGE)}
                    >
                      Show more
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>

          <aside className="hidden lg:block">
            <div className="thin-scroll sticky top-[5.5rem] max-h-[calc(100dvh-6.5rem)] overflow-y-auto rounded-2xl border border-neon/60 bg-surface p-4 shadow-neon-sm">
              <FiltersPanel applied={filters} chains={chains} onApply={apply} />
            </div>
          </aside>
        </div>

        <footer className="mt-10 border-t border-white/5 pt-4 text-xs text-muted">
          Market data from{" "}
          <a
            className="underline hover:text-neon"
            href="https://dexscreener.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            DEX Screener
          </a>
          . Memecoins are extremely risky. Nothing here is financial advice.
        </footer>
      </main>

      <TokenDetail
        selected={selected}
        initial={selectedToken}
        demo={demo || isDemo}
        onClose={close}
      />
    </>
  );
}

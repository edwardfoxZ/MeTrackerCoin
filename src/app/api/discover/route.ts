import { NextResponse } from "next/server";
import { proxyBackend } from "@/lib/backend";
import { errorResponse, isDemoRequest } from "@/lib/api";
import { getProviders } from "@/lib/providers";
import { FilterQueryError, matchesFilterCriteria, parseFilterQuery, type FilterCriteria } from "@/lib/filters";
import type { DiscoverResponse, FilterSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  let criteria: FilterCriteria;
  try {
    criteria = parseFilterQuery(url.searchParams, ["demo"]);
  } catch (error) {
    if (error instanceof FilterQueryError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: "Invalid filters." }, { status: 400 });
  }

  if (!isDemoRequest(request.url)) {
    const query = url.searchParams.toString();
    const proxied = await proxyBackend(`/v1/discover${query ? `?${query}` : ""}`);
    if (proxied) return proxied;
  }
  try {
    const { market, matchEngine, signals, source } = getProviders(isDemoRequest(request.url));
    const found = await market.discover();
    const enriched = signals ? await signals.enrich(found.tokens) : found.tokens;
    const eligible = enriched.filter((token) => matchesFilterCriteria(token, { ...criteria, hideHighRisk: false }));
    const tokens = eligible.filter((token) => matchesFilterCriteria(token, criteria));
    const withProviderData = eligible.filter((token) => token.securitySignals != null || token.gmgnRisk != null).length;
    const filtering: FilterSummary = {
      totalBefore: enriched.length,
      totalAfter: tokens.length,
      riskScan: {
        requested: criteria.hideHighRisk,
        candidates: criteria.hideHighRisk ? eligible.length : 0,
        scanned: 0,
        withProviderData,
        withoutProviderData: Math.max(0, eligible.length - withProviderData),
        notScanned: 0,
        limit: 0,
      },
    };
    const body: DiscoverResponse = {
      tokens,
      matches: await matchEngine.getMatches(tokens),
      matchEngine: matchEngine.name,
      source,
      partial: found.partial,
      updatedAt: Date.now(),
      filtering,
      availableChains: [...new Set(enriched.map((token) => token.chainId))].sort(),
    };
    return NextResponse.json(body);
  } catch (error) {
    return errorResponse(error);
  }
}

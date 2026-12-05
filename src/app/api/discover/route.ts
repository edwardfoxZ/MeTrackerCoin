import { NextResponse } from "next/server";
import { proxyBackend } from "@/lib/backend";
import { errorResponse, isDemoRequest } from "@/lib/api";
import { getProviders } from "@/lib/providers";
import type { DiscoverResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!isDemoRequest(request.url)) {
    const proxied = await proxyBackend("/v1/discover");
    if (proxied) return proxied;
  }
  try {
    const { market, matchEngine, signals, source } = getProviders(isDemoRequest(request.url));
    const found = await market.discover();
    const tokens = signals ? await signals.enrich(found.tokens) : found.tokens;
    const body: DiscoverResponse = {
      tokens,
      matches: await matchEngine.getMatches(tokens),
      matchEngine: matchEngine.name,
      source,
      partial: found.partial,
      updatedAt: Date.now(),
    };
    return NextResponse.json(body);
  } catch (error) {
    return errorResponse(error);
  }
}

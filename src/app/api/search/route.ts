import { NextResponse } from "next/server";
import { proxyBackend } from "@/lib/backend";
import { errorResponse, isDemoRequest } from "@/lib/api";
import { getProviders } from "@/lib/providers";
import type { SearchResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (!query || query.length > 100) {
    return NextResponse.json({ error: "Query must be 1-100 characters." }, { status: 400 });
  }
  if (!isDemoRequest(request.url)) {
    const proxied = await proxyBackend("/v1/search?q=" + encodeURIComponent(query));
    if (proxied) return proxied;
  }
  try {
    const { market, signals, source } = getProviders(isDemoRequest(request.url));
    const found = await market.search(query);
    const body: SearchResponse = { tokens: signals ? await signals.enrich(found) : found, source };
    return NextResponse.json(body);
  } catch (error) {
    return errorResponse(error);
  }
}

import { NextResponse } from "next/server";
import { proxyBackend } from "@/lib/backend";
import { errorResponse, isDemoRequest } from "@/lib/api";
import { getProviders } from "@/lib/providers";
import type { TokenResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

const CHAIN = /^[a-z0-9-]{2,30}$/;
const ADDRESS = /^[A-Za-z0-9:_.-]{3,120}$/;

export async function GET(request: Request, { params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain, address } = await params;
  if (!CHAIN.test(chain) || !ADDRESS.test(address) || address.includes("..")) {
    return NextResponse.json({ error: "Invalid chain or address." }, { status: 400 });
  }
  if (!isDemoRequest(request.url)) {
    const proxied = await proxyBackend("/v1/token/" + encodeURIComponent(chain) + "/" + encodeURIComponent(address));
    if (proxied) return proxied;
  }
  try {
    const { market, signals, source } = getProviders(isDemoRequest(request.url));
    const found = await market.getToken(chain, address);
    if (!found) return NextResponse.json({ error: "No pools found for this token." }, { status: 404 });
    const [token] = signals ? await signals.enrich([found]) : [found];
    const body: TokenResponse = { token: token!, source };
    return NextResponse.json(body);
  } catch (error) {
    return errorResponse(error);
  }
}

import { NextResponse } from "next/server";
import { proxyBackend } from "@/lib/backend";

export const dynamic = "force-dynamic";

const CHAIN = /^[a-z0-9-]{2,30}$/;
const ADDRESS = /^[A-Za-z0-9:_.-]{3,120}$/;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ chain: string; address: string }> },
) {
  const { chain, address } = await params;
  if (!CHAIN.test(chain) || !ADDRESS.test(address) || address.includes("..")) {
    return NextResponse.json({ error: "Invalid chain or address." }, { status: 400 });
  }

  const proxied = await proxyBackend(
    "/v1/security/" + encodeURIComponent(chain) + "/" + encodeURIComponent(address),
  );
  return proxied ?? NextResponse.json(
    { error: "Security reports require the separate backend service.", backendUnavailable: true },
    { status: 503 },
  );
}

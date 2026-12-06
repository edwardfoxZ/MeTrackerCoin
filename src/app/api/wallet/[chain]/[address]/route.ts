import { NextResponse } from "next/server";
import { clientId, rateLimit, SOLANA_ADDRESS } from "@/lib/intel/http";
import { bad, failure } from "@/lib/intel/routes";
import { fetchWalletRoutes } from "@/lib/intel/wallet";

export const dynamic = "force-dynamic";

/** /api/wallet/solana/<wallet>?token=<mint>. Each call can fan out to ~20 RPC requests, so it is limited. */
export async function GET(request: Request, { params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain, address } = await params;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (chain !== "solana") return bad("Wallet routes are only available on Solana for now.", 501);
  if (!SOLANA_ADDRESS.test(address) || !SOLANA_ADDRESS.test(token)) return bad("Invalid wallet or token address.");
  if (!rateLimit(`wallet:${clientId(request)}`, 20, 60_000)) return bad("Too many wallet lookups. Wait a minute.", 429);
  try {
    return NextResponse.json(await fetchWalletRoutes(address, token));
  } catch (error) {
    return failure(error);
  }
}

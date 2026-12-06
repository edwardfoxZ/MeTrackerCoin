import { NextResponse } from "next/server";
import { ADDRESS, bad, CHAIN, failure } from "@/lib/intel/routes";
import { fetchTraders } from "@/lib/intel/traders";

export const dynamic = "force-dynamic";

/** /api/traders/solana/<pool>?token=<token address> */
export async function GET(request: Request, { params }: { params: Promise<{ chain: string; pool: string }> }) {
  const { chain, pool } = await params;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!CHAIN.test(chain) || !ADDRESS.test(pool) || !ADDRESS.test(token)) return bad("Invalid chain, pool or token.");
  try {
    return NextResponse.json(await fetchTraders(chain, token, pool));
  } catch (error) {
    return failure(error);
  }
}

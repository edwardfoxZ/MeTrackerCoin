import { NextResponse } from "next/server";
import { fetchIntel } from "@/lib/intel/holders";
import { ADDRESS, bad, CHAIN, failure } from "@/lib/intel/routes";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ chain: string; address: string }> }) {
  const { chain, address } = await params;
  if (!CHAIN.test(chain) || !ADDRESS.test(address)) return bad("Invalid chain or address.");
  try {
    return NextResponse.json(await fetchIntel(chain, address));
  } catch (error) {
    return failure(error);
  }
}

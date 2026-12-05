import "server-only";
import { NextResponse } from "next/server";
import { UpstreamError } from "./dexscreener/client";

export function errorResponse(error: unknown) {
  if (error instanceof UpstreamError) {
    return NextResponse.json({ error: error.message }, { status: error.status === 429 ? 429 : 502 });
  }
  console.error(error);
  return NextResponse.json({ error: "Something went wrong on the server." }, { status: 500 });
}

export const isDemoRequest = (url: string) => new URL(url).searchParams.get("demo") === "1";

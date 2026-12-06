import "server-only";
import { NextResponse } from "next/server";
import { IntelError } from "./http";

export const CHAIN = /^[a-z0-9-]{2,30}$/;
export const ADDRESS = /^[A-Za-z0-9:_.-]{3,120}$/;

export const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export function failure(error: unknown) {
  if (error instanceof IntelError) return bad(error.message, error.status === 429 ? 429 : error.status === 404 ? 404 : error.status === 501 ? 501 : 502);
  console.error(error);
  return bad("Something went wrong on the server.", 500);
}

import { NextResponse } from "next/server";

/** Proxies to the separate backend when configured; null keeps local providers active. */
export async function proxyBackend(path: string): Promise<NextResponse | null> {
  const base = process.env.BACKEND_URL?.replace(/\/$/, "");
  if (!base) return null;
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.BACKEND_API_SECRET) headers.authorization = `Bearer ${process.env.BACKEND_API_SECRET}`;
  try {
    const response = await fetch(`${base}${path}`, {
      headers,
      cache: "no-store",
      // The risk filter may fan out to a bounded set of cached third-party checks.
      signal: AbortSignal.timeout(65_000),
    });
    const body = await response.text();
    return new NextResponse(body, {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") || "application/json", "cache-control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Backend server did not respond.", backendUnavailable: true }, { status: 503 });
  }
}

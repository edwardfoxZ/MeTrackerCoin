import { NextResponse } from "next/server";
import { askAi, aiConfigured, buildContext, type ChatMessage } from "@/lib/intel/ai";
import { clientId, rateLimit, SOLANA_ADDRESS } from "@/lib/intel/http";
import { ADDRESS, bad, CHAIN, failure } from "@/lib/intel/routes";

export const dynamic = "force-dynamic";

const CHECK_PROMPT =
  "Run an AI check of this token. In 4 short bullet lines: the biggest red flag, the biggest positive, what the top traders and holders suggest, and what is unknown. Then one line with your overall read.";

export async function GET() {
  return NextResponse.json({ configured: aiConfigured() });
}

interface Body {
  kind?: "check" | "chat";
  chainId?: string;
  address?: string;
  wallet?: string | null;
  messages?: { role?: string; content?: unknown }[];
}

export async function POST(request: Request) {
  if (!aiConfigured()) return bad("AI is not configured. Set ANTHROPIC_API_KEY on the server.", 501);
  if (!rateLimit(`ai:${clientId(request)}`, 12, 10 * 60_000)) return bad("Too many AI requests. Wait a few minutes.", 429);

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return bad("Invalid JSON.");
  }
  const { chainId = "", address = "", wallet = null } = body;
  if (!CHAIN.test(chainId) || !ADDRESS.test(address)) return bad("Invalid chain or address.");
  if (wallet && !SOLANA_ADDRESS.test(wallet)) return bad("Invalid wallet address.");

  let messages: ChatMessage[];
  if (body.kind === "check") {
    messages = [{ role: "user", content: CHECK_PROMPT }];
  } else {
    messages = (body.messages ?? [])
      .slice(-10)
      .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .map((m) => ({ role: m.role as ChatMessage["role"], content: (m.content as string).slice(0, 2_000) }));
    // The API needs the conversation to start with, and end on, a user turn.
    while (messages[0]?.role === "assistant") messages.shift();
    if (!messages.length || messages.at(-1)!.role !== "user") return bad("Send a question.");
  }

  try {
    const context = await buildContext(chainId, address, wallet);
    return NextResponse.json({ reply: await askAi(context, messages) });
  } catch (error) {
    return failure(error);
  }
}

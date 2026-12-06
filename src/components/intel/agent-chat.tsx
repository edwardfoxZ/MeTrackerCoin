"use client";

import { Bot, Loader2, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { shortAddress } from "@/lib/format";
import { Button } from "../ui/button";
import { postAi } from "./ai-check";
import { Panel } from "./shared";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = [
  "Are the top traders connected to the dev?",
  "Which holders look like insiders or a cluster?",
  "Who is making money here, and could it be the same group?",
  "What are the biggest risks?",
];

interface Props {
  chainId: string;
  address: string;
  wallet: string | null;
  onClearWallet: () => void;
  aiConfigured: boolean | null;
}

export function AgentChat({ chainId, address, wallet, onClearWallet, aiConfigured }: Props) {
  const key = `${chainId}:${address}`;
  const [thread, setThread] = useState<{ key: string; messages: Msg[] }>({ key, messages: [] });
  const messages = thread.key === key ? thread.messages : [];
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const live = useRef(key);
  live.current = key;

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, busy]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    const next = [...messages, { role: "user" as const, content: question }];
    setThread({ key, messages: next });
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const reply = await postAi({ kind: "chat", chainId, address, wallet, messages: next });
      // The detail view may have moved to another token while waiting.
      if (live.current === key) setThread({ key, messages: [...next, { role: "assistant", content: reply }] });
    } catch (e) {
      if (live.current === key) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title={<span className="flex items-center gap-1.5"><Bot className="h-4 w-4 text-neon" /> AI agent</span>} hint="Finds trader connections and explains what the data shows">
      {aiConfigured === false ? (
        <p className="py-3 text-center text-xs text-muted">The AI agent is off. Set <code className="font-mono">ANTHROPIC_API_KEY</code> on the server (see <code className="font-mono">.env.example</code>) and restart.</p>
      ) : (
        <>
          <div aria-live="polite" className="max-h-72 space-y-2 overflow-y-auto pr-1 thin-scroll">
            {!messages.length && (
              <div className="flex flex-wrap gap-1.5">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} disabled={busy} className="rounded-full border border-neon/30 px-2.5 py-1 text-xs hover:border-neon hover:bg-neon/10">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "ml-auto max-w-[85%] rounded-xl bg-neon/20 px-3 py-2 text-sm" : "max-w-[92%] whitespace-pre-wrap rounded-xl bg-surface px-3 py-2 text-sm leading-relaxed"}>
                {m.content}
              </div>
            ))}
            {busy && <p className="flex items-center gap-2 text-xs text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Reading the data…</p>}
            {error && <p role="alert" className="text-xs text-down">{error}</p>}
            <div ref={end} />
          </div>
          <form
            className="mt-2 flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            {wallet && chainId === "solana" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-neon/40 bg-neon/10 px-2 py-1 text-xs" title="The agent will also read this wallet's recent transfers">
                Focus {shortAddress(wallet)}
                <button type="button" onClick={onClearWallet} aria-label="Stop focusing this wallet"><X className="h-3 w-3" /></button>
              </span>
            )}
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              placeholder="Ask about the dev, holders, traders or a wallet…"
              aria-label="Ask the AI agent"
              className="h-10 min-w-0 flex-1 rounded-lg border border-neon/30 bg-background px-3 text-base outline-none focus:border-neon sm:text-sm"
            />
            <Button type="submit" size="icon" disabled={busy || !input.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
          </form>
          <p className="mt-1.5 text-[11px] text-muted">Answers come only from the data on this page and can be wrong. Not financial advice.</p>
        </>
      )}
    </Panel>
  );
}

"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import type { Credibility } from "@/lib/intel/types";
import { Button } from "../ui/button";
import { verdictTone } from "./credibility-card";
import { cn } from "@/lib/utils";

interface Props {
  chainId: string;
  address: string;
  credibility: Credibility;
  aiConfigured: boolean | null;
  disabled: boolean;
}

export async function postAi(body: unknown): Promise<string> {
  const res = await fetch("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as { reply?: string; error?: string } | null;
  if (!res.ok || !data?.reply) throw new Error(data?.error ?? `Request failed (HTTP ${res.status}).`);
  return data.reply;
}

export function AiCheck({ chainId, address, credibility: c, aiConfigured, disabled }: Props) {
  const [result, setResult] = useState<{ key: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = `${chainId}:${address}`;
  const text = result?.key === key ? result.text : null;

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult({ key, text: await postAi({ kind: "check", chainId, address }) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="AI check" className="rounded-xl border border-neon/50 bg-gradient-to-r from-neon/10 to-transparent p-3 shadow-neon-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 className="flex items-center gap-2 text-base font-bold sm:text-lg">
          <Sparkles aria-hidden className="h-5 w-5 text-neon" /> AI check
        </h3>
        <p className="text-sm">
          Protocol verdict: <strong className={verdictTone(c)}>{c.verdict}{c.score != null && ` (${c.score}/100)`}</strong>
          <span className="text-muted"> · {c.factors.filter((f) => f.points != null && f.points / f.max < 0.35).length} weak, {c.factors.filter((f) => f.points == null).length} unknown checks</span>
        </p>
        <Button size="sm" className="ml-auto" onClick={run} disabled={busy || disabled || aiConfigured === false} title={aiConfigured === false ? "Set ANTHROPIC_API_KEY on the server to enable the written AI check." : undefined}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {text ? "Re-run" : "Run AI check"}
        </Button>
      </div>
      {aiConfigured === false && <p className="mt-1.5 text-xs text-muted">The score above is rule-based and works without AI. For a written check and the chat below, set <code className="font-mono">ANTHROPIC_API_KEY</code> on the server.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-down">{error}</p>}
      {text && <p className={cn("mt-2 whitespace-pre-wrap rounded-lg bg-black/40 p-3 text-sm leading-relaxed")}>{text}</p>}
    </section>
  );
}

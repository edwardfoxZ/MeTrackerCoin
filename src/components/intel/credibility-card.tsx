"use client";

import type { Credibility } from "@/lib/intel/types";
import { cn } from "@/lib/utils";
import { Panel } from "./shared";

export const verdictTone = (c: Credibility) => (c.score == null ? "text-muted" : c.score >= 75 ? "text-up" : c.score >= 50 ? "text-warn" : "text-down");

export function CredibilityCard({ credibility: c, loading }: { credibility: Credibility; loading: boolean }) {
  return (
    <Panel title="Credibility" hint={`${Math.round(c.coverage * 100)}% of checks had data`}>
      <div className="mb-3 flex items-center gap-3">
        <span className={cn("font-mono text-4xl font-black tabular-nums", verdictTone(c))}>{c.score ?? "—"}</span>
        <span>
          <span className={cn("block text-sm font-bold", verdictTone(c))}>{loading && c.score == null ? "Checking…" : c.verdict}</span>
          <span className="block text-[11px] text-muted">out of 100 · a heuristic, not an audit</span>
        </span>
      </div>
      {c.capped && <p className="mb-2 text-xs text-down">{c.capped}</p>}
      <ul className="space-y-1.5">
        {c.factors.map((f) => (
          <li key={f.id} title={f.note}>
            <div className="flex items-baseline justify-between text-xs">
              <span>{f.label}</span>
              <span className="font-mono text-muted">{f.points == null ? "n/a" : `${f.points}/${f.max}`}</span>
            </div>
            <div className="mt-0.5 h-1 rounded-full bg-white/10">
              <div className={cn("h-full rounded-full", f.points == null ? "bg-transparent" : f.points / f.max >= 0.7 ? "bg-up" : f.points / f.max >= 0.35 ? "bg-warn" : "bg-down")} style={{ width: `${f.points == null ? 0 : (f.points / f.max) * 100}%` }} />
            </div>
            <p className="text-[11px] text-muted">{f.note}</p>
          </li>
        ))}
      </ul>
      {c.score == null && !loading && <p className="mt-2 text-xs text-muted">Too little data to rate this token. Unknown does not mean safe.</p>}
    </Panel>
  );
}

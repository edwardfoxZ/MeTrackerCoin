"use client";

import { Filter, Info, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import {
  DEFAULT_FILTERS,
  LIQUIDITY_STEPS,
  MARKET_CAP_STEPS,
  VOLUME_STEPS,
  type AgeFilter,
  type ChangeFilter,
  type Filters,
  type Range,
} from "@/lib/filters";
import { chainLabel, formatUsdCompact } from "@/lib/format";
import { Button } from "./ui/button";
import { Select } from "./ui/select";
import { RangeSlider } from "./ui/slider";
import { Switch } from "./ui/switch";

const AGE_OPTIONS: { value: AgeFilter; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "1d", label: "Under 24 hours" },
  { value: "7d", label: "Under 7 days" },
  { value: "30d", label: "Under 30 days" },
  { value: "180d", label: "Under 6 months" },
  { value: "older", label: "Over 6 months" },
];

const CHANGE_OPTIONS: { value: ChangeFilter; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "gainers", label: "Gainers" },
  { value: "losers", label: "Losers" },
  { value: "movers", label: "Movers (±20%)" },
];

function Label({ children, hint }: { children: React.ReactNode; hint: string }) {
  return (
    <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
      {children}
      <span title={hint}>
        <Info aria-label={hint} className="h-3.5 w-3.5 text-muted" />
      </span>
    </p>
  );
}

function RangeField({ label, hint, steps, value, onChange }: { label: string; hint: string; steps: number[]; value: Range; onChange: (v: Range) => void }) {
  const last = steps.length - 1;
  const text = (i: number) => `${formatUsdCompact(steps[i])}${i === last ? "+" : ""}`;
  return (
    <div>
      <Label hint={hint}>{label}</Label>
      <RangeSlider value={value} max={last} onValueChange={onChange} labels={[`${label} minimum`, `${label} maximum`]} valueText={[text(value[0]), text(value[1])]} />
      <div className="mt-1 flex justify-between font-mono text-xs text-muted">
        <span>{text(value[0])}</span>
        <span>{text(value[1])}</span>
      </div>
    </div>
  );
}

interface Props {
  applied: Filters;
  chains: string[];
  onApply: (f: Filters) => void;
  heading?: React.ReactNode;
}

export function FiltersPanel({ applied, chains, onApply, heading }: Props) {
  const [draft, setDraft] = useState(applied);
  useEffect(() => setDraft(applied), [applied]);
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(applied);

  const chainOptions = [{ value: "all", label: "All chains" }, ...[...new Set([...chains, ...(draft.chain === "all" ? [] : [draft.chain])])].map((c) => ({ value: c, label: chainLabel(c) }))];

  return (
    <form
      aria-label="Filters"
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        onApply(draft);
      }}
    >
      <div className="flex items-center gap-2 border-b border-neon/20 pb-3 text-lg font-bold">
        <Filter aria-hidden className="h-5 w-5 text-neon" />
        {heading ?? <h2>Filters</h2>}
      </div>
      <RangeField label="Market Cap" hint="Reported market cap in USD" steps={MARKET_CAP_STEPS} value={draft.marketCap} onChange={(v) => set("marketCap", v)} />
      <RangeField label="Liquidity" hint="Liquidity in the main pool" steps={LIQUIDITY_STEPS} value={draft.liquidity} onChange={(v) => set("liquidity", v)} />
      <div>
        <Label hint="Age of the oldest known pool">Age</Label>
        <Select label="Age" value={draft.age} onValueChange={(v) => set("age", v)} options={AGE_OPTIONS} />
      </div>
      <div>
        <Label hint="Blockchain the pool is on">Chain</Label>
        <Select label="Chain" value={draft.chain} onValueChange={(v) => set("chain", v)} options={chainOptions} />
      </div>
      <RangeField label="Volume (24h)" hint="24h volume of the main pool" steps={VOLUME_STEPS} value={draft.volume} onChange={(v) => set("volume", v)} />
      <div>
        <Label hint="Price change over the last 24 hours">24h change</Label>
        <Select label="24h change" value={draft.change} onValueChange={(v) => set("change", v)} options={CHANGE_OPTIONS} />
      </div>
      <div>
        <label className="flex items-center justify-between gap-3 text-sm font-semibold">
          Hide known high-risk
          <Switch checked={draft.hideHighRisk} onCheckedChange={(v) => set("hideHighRisk", v)} />
        </label>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          Excludes known severe signals (honeypot, active authorities, blacklist/pause, adjustable tax/limits, unlocked LP and major concentration). Owner/proxy warnings remain visible; missing data is unknown, not safe.
        </p>
      </div>
      <div className="space-y-2 pt-1">
        <Button type="submit" className="w-full">
          <Filter className="h-4 w-4" /> Apply Filters{dirty ? " •" : ""}
        </Button>
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            setDraft(DEFAULT_FILTERS);
            onApply(DEFAULT_FILTERS);
          }}
        >
          <RotateCcw className="h-4 w-4" /> Reset
        </Button>
      </div>
    </form>
  );
}

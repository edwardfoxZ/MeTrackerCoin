import { useId } from "react";
import type { Token } from "@/lib/types";

const WINDOWS = [
  ["h24", 0],
  ["h6", 18],
  ["h1", 23],
  ["m5", 23.92],
] as const;

/**
 * Not a price chart: it joins the few points that can be derived from the reported
 * 24h / 6h / 1h / 5m changes. The full chart is in the detail view.
 */
export function trendPoints(change: Token["priceChange"]): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (const [key, x] of WINDOWS) {
    const c = change[key];
    if (c != null && c > -100) points.push({ x, y: 1 / (1 + c / 100) });
  }
  points.push({ x: 24, y: 1 });
  return points;
}

export function Sparkline({ change, className }: { change: Token["priceChange"]; className?: string }) {
  const id = useId();
  const points = trendPoints(change);
  if (points.length < 3) return null;
  const ys = points.map((p) => p.y);
  const min = Math.min(...ys);
  const span = Math.max(...ys) - min || 1;
  const line = points.map((p) => `${((p.x / 24) * 100).toFixed(2)},${(36 - ((p.y - min) / span) * 32).toFixed(2)}`).join(" ");
  const startX = ((points[0]!.x / 24) * 100).toFixed(2);

  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className={className} role="img" aria-label="Approximate 24 hour trend">
      <title>Approximate 24h trend (from 24h, 6h, 1h and 5m changes)</title>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ff2d8a" stopOpacity="0.28" />
          <stop offset="1" stopColor="#ff2d8a" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`${startX},40 ${line} 100,40`} fill={`url(#${id})`} />
      <polyline points={line} fill="none" stroke="#ff2d8a" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

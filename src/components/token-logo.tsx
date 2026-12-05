"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export function TokenLogo({ src, symbol, className }: { src: string | null; symbol: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const base = cn("h-12 w-12 shrink-0 rounded-full ring-1 ring-neon/40", className);
  if (src && failed !== src) {
    // Logos come from many third-party hosts, so next/image is not used.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(src)} className={cn(base, "object-cover")} />;
  }
  return (
    <div aria-hidden className={cn(base, "grid place-items-center bg-gradient-to-br from-neon/40 to-raised font-mono text-sm font-bold")}>
      {symbol.slice(0, 2).toUpperCase()}
    </div>
  );
}

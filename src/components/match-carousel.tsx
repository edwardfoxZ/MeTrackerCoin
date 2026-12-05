"use client";

import { animate, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Match, Token } from "@/lib/types";
import { MatchCard } from "./token-card";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

interface Props {
  matches: Match[];
  loading: boolean;
  engine: string;
  onSelect: (t: Token) => void;
}

const CARD = "w-[16rem] shrink-0 snap-start";

export function MatchCarousel({ matches, loading, engine, onSelect }: Props) {
  const track = useRef<HTMLUListElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const reduceMotion = useReducedMotion();

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const next = {
      start: el.scrollLeft <= 2,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
    };
    setEdges((prev) =>
      prev.start === next.start && prev.end === next.end ? prev : next,
    );
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("resize", measure);
      stop.current?.();
    };
  }, [measure, matches, loading]);

  const page = (direction: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    stop.current?.();
    const target = Math.max(
      0,
      Math.min(
        el.scrollWidth - el.clientWidth,
        el.scrollLeft + direction * el.clientWidth * 0.85,
      ),
    );
    if (reduceMotion) {
      el.scrollLeft = target;
      return;
    }
    // Snapping fights a frame-by-frame scroll animation, so pause it while animating.
    el.style.scrollSnapType = "none";
    const controls = animate(el.scrollLeft, target, {
      type: "spring",
      stiffness: 210,
      damping: 32,
      onUpdate: (v) => (el.scrollLeft = v),
      onComplete: () => (el.style.scrollSnapType = ""),
    });
    stop.current = () => {
      controls.stop();
      el.style.scrollSnapType = "";
    };
  };

  return (
    <section aria-labelledby="matches-title" className="grid-glow relative">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="matches-title"
            className="flex items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl"
          >
            <Sparkles
              aria-hidden
              className="h-7 w-7 text-neon drop-shadow-[0_0_8px_#ff2d8a]"
            />
            <span>
              Top matches by <span className="text-neon text-glow">AI</span>
            </span>
          </h2>
          <p className="mt-1 text-xs text-muted">
            {engine === "heuristic"
              ? "No AI model connected yet: ranked by volume, liquidity, momentum and buy share. Not financial advice."
              : `Ranked by ${engine}. Not financial advice.`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="icon"
            className="rounded-full"
            onClick={() => page(-1)}
            disabled={edges.start}
            aria-label="Previous matches"
          >
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="rounded-full"
            onClick={() => page(1)}
            disabled={edges.end}
            aria-label="Next matches"
          >
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      </div>

      {!loading && !matches.length ? (
        <p className="rounded-2xl border border-dashed border-neon/25 p-8 text-center text-sm text-muted">
          No token passes the high-risk screen right now. Browse the grid below.
        </p>
      ) : (
        <ul
          ref={track}
          onScroll={measure}
          className="no-scrollbar -mx-1 flex snap-x gap-3 overflow-x-auto px-1 py-2"
        >
          {loading
            ? Array.from({ length: 6 }, (_, i) => (
                <li key={i} className={CARD}>
                  <Skeleton className="h-[11.5rem] rounded-2xl" />
                </li>
              ))
            : matches.map((m, i) => (
                <motion.li
                  key={m.token.id}
                  className={CARD}
                  initial={reduceMotion ? false : { opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i, 6) * 0.05 }}
                >
                  <MatchCard
                    token={m.token}
                    score={m.score}
                    reasons={m.reasons}
                    onSelect={onSelect}
                  />
                </motion.li>
              ))}
        </ul>
      )}
    </section>
  );
}

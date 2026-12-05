"use client";

import { useEffect } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { formatPrice } from "@/lib/format";

/** Interpolates between price snapshots without changing the surrounding card layout. */
export function AnimatedPrice({
  value,
  className,
}: {
  value: number | null;
  className?: string;
}) {
  const target = useMotionValue(value ?? 0);
  const spring = useSpring(target, {
    stiffness: 120,
    damping: 24,
    mass: 0.55,
  });
  const formatted = useTransform(spring, (latest) => formatPrice(latest));

  useEffect(() => {
    if (value !== null && Number.isFinite(value)) target.set(value);
  }, [value, target]);

  if (value === null || !Number.isFinite(value)) {
    return <span className={className}>—</span>;
  }

  return (
    <motion.span
      className={className}
      aria-label={formatPrice(value)}
      aria-live="off"
    >
      {formatted}
    </motion.span>
  );
}

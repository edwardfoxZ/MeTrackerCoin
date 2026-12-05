"use client";

import * as SliderPrimitive from "@radix-ui/react-slider";

interface Props {
  value: [number, number];
  max: number;
  onValueChange: (value: [number, number]) => void;
  labels: [string, string];
  valueText: [string, string];
}

export function RangeSlider({ value, max, onValueChange, labels, valueText }: Props) {
  return (
    <SliderPrimitive.Root
      className="relative flex h-5 w-full touch-none select-none items-center"
      value={value}
      min={0}
      max={max}
      step={1}
      onValueChange={(v) => onValueChange([v[0]!, v[1]!])}
    >
      <SliderPrimitive.Track className="relative h-1.5 grow rounded-full bg-white/10">
        <SliderPrimitive.Range className="absolute h-full rounded-full bg-neon shadow-neon-sm" />
      </SliderPrimitive.Track>
      {[0, 1].map((i) => (
        <SliderPrimitive.Thumb
          key={i}
          aria-label={labels[i]}
          aria-valuetext={valueText[i]}
          className="block h-4 w-4 rounded-full border-2 border-white/80 bg-neon shadow-neon-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        />
      ))}
    </SliderPrimitive.Root>
  );
}

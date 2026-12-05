import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "#0a0a0a",
        surface: "#111013",
        raised: "#19171c",
        foreground: "#f6f2f5",
        muted: "#a49ca5",
        neon: "#ff2d8a",
        up: "#22e584",
        down: "#ff5565",
        warn: "#ffb020",
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        neon: "0 0 0 1px rgba(255,45,138,.55), 0 0 22px -4px rgba(255,45,138,.55)",
        "neon-sm": "0 0 14px -4px rgba(255,45,138,.7)",
      },
    },
  },
  plugins: [],
};

export default config;

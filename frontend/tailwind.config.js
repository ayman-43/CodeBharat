/** @type {import('tailwindcss').Config} */
const INK = "#1B1446";
const PAPER = "#FFFFFF";
const STONE = "#F4F6FF";
const BRAND = {
  haldi: "#FFC21A",
  rani: "#FF3D8B",
  peacock: "#00A396",
  sky: "#4F6BFF",
  red: "#E0303A",
};

function mix(a, b, t) {
  const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16));
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
function tone(base, t) {
  if (t === 500) return base;
  return t < 500 ? mix(base, PAPER, ((500 - t) / 450) * 0.92) : mix(base, INK, ((t - 500) / 450) * 0.8);
}
function scale(base) {
  return { DEFAULT: base, ...Object.fromEntries(STEPS.map((n) => [n, tone(base, n)])) };
}

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        body: ["Hind", "system-ui", "sans-serif"],
        sans: ["Hind", "system-ui", "sans-serif"],
        display: ["Unbounded", "Hind", "sans-serif"],
        headline: ["Unbounded", "Hind", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "monospace"],
      },
      colors: {
        ink: scale(INK),
        paper: PAPER,
        stone: STONE,
        haldi: scale(BRAND.haldi),
        rani: scale(BRAND.rani),
        peacock: scale(BRAND.peacock),
        bsky: scale(BRAND.sky),
        cbred: scale(BRAND.red),
      },
      boxShadow: {
        sticker: `4px 4px 0 0 ${INK}`,
        "sticker-lg": `7px 7px 0 0 ${INK}`,
        "sticker-sm": `2px 2px 0 0 ${INK}`,
        "sticker-rani": `3px 3px 0 0 ${BRAND.rani}`,
      },
      keyframes: {
        slap: {
          "0%": { opacity: "0", transform: "translateY(-24px) scale(1.06) rotate(var(--tilt, 0deg))" },
          "60%": { opacity: "1", transform: "translateY(3px) scale(0.98) rotate(var(--tilt, 0deg))" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1) rotate(var(--tilt, 0deg))" },
        },
      },
      animation: {
        slap: "slap 0.55s cubic-bezier(.2,.9,.3,1.2) both",
      },
    },
  },
  plugins: [],
};

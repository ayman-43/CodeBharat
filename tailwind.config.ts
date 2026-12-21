import type { Config } from 'tailwindcss';

/* ── CodeBharat "desi sticker book" palette ─────────────────────────────
 * The old UI hard-codes dark-theme Tailwind colours in ~56 files (text-white,
 * bg-slate-900, text-blue-400 …). Instead of editing each file, every old
 * scale is remapped here: neutrals and hues are lightness-INVERTED (900 ↔ 100)
 * so dark-theme classes read correctly on white paper, and each hue maps to the
 * nearest brand colour. `white` becomes ink, so text-white / bg-white/[0.08]
 * turn into ink text and faint ink tints. */
const INK = '#1B1446';
const PAPER = '#FFFFFF';
const STONE = '#F4F6FF';
const BRAND = {
  haldi: '#FFC21A',
  rani: '#FF3D8B',
  peacock: '#00A396',
  sky: '#4F6BFF',
  red: '#E0303A',
};

function mix(a: string, b: string, t: number): string {
  const pa = a.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  const pb = b.match(/\w\w/g)!.map((h) => parseInt(h, 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
/** Tone t (50 light … 950 dark) of a base colour. */
function tone(base: string, t: number): string {
  if (t === 500) return base;
  return t < 500 ? mix(base, PAPER, ((500 - t) / 450) * 0.92) : mix(base, INK, ((t - 500) / 450) * 0.8);
}
/** A scale whose step N holds tone(1000 - N): dark-theme classes flip to light-theme equivalents. */
function inverted(base: string): Record<number, string> {
  return Object.fromEntries(STEPS.map((n) => [n, tone(base, 1000 - n)]));
}
/** Same, for brand utilities used by the new UI (not inverted). */
function scale(base: string): Record<number | 'DEFAULT', string> {
  return { DEFAULT: base, ...Object.fromEntries(STEPS.map((n) => [n, tone(base, n)])) };
}
const NEUTRAL = inverted('#6E6A86');
const legacy = {
  white: INK,
  slate: NEUTRAL, gray: NEUTRAL, zinc: NEUTRAL, neutral: NEUTRAL, stone: NEUTRAL,
  blue: inverted(BRAND.sky), indigo: inverted(BRAND.sky), sky: inverted(BRAND.sky), cyan: inverted(BRAND.peacock),
  purple: inverted(BRAND.rani), violet: inverted(BRAND.rani), fuchsia: inverted(BRAND.rani), pink: inverted(BRAND.rani), rose: inverted(BRAND.rani),
  green: inverted(BRAND.peacock), emerald: inverted(BRAND.peacock), teal: inverted(BRAND.peacock), lime: inverted(BRAND.peacock),
  yellow: inverted('#E0A100'), amber: inverted('#E0A100'), orange: inverted('#F07A1A'),
  red: inverted(BRAND.red),
};

const config = {
  darkMode: ['class'],
  content: [
    './pages/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './app/**/*.{ts,tsx}',
    './src/**/*.{ts,tsx}',
  ],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        body: ['var(--font-hind)', 'var(--font-tamil)', 'var(--font-telugu)', 'var(--font-bengali)', 'system-ui', 'sans-serif'],
        headline: ['var(--font-unbounded)', 'var(--font-hind)', 'sans-serif'],
        display: ['var(--font-unbounded)', 'var(--font-hind)', 'sans-serif'],
      },
      colors: {
        ...legacy,
        ink: scale(INK),
        paper: PAPER,
        stone: { ...legacy.stone, DEFAULT: STONE },
        mute: '#8C8C8C',
        haldi: scale(BRAND.haldi),
        rani: scale(BRAND.rani),
        peacock: scale(BRAND.peacock),
        bsky: scale(BRAND.sky),
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))',
        },
        // Old neon names now point at brand colours
        neon: { cyan: BRAND.peacock, purple: BRAND.rani, emerald: BRAND.peacock, pink: BRAND.rani, blue: BRAND.sky },
        'neon-cyan': BRAND.peacock,
        'neon-purple': BRAND.rani,
        'neon-emerald': BRAND.peacock,
        'neon-pink': BRAND.rani,
        'neon-blue': BRAND.sky,
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 4px)",
        sm: "calc(var(--radius) - 8px)",
        xl: "calc(var(--radius) + 4px)",
        "2xl": "calc(var(--radius) + 12px)",
        "3xl": "1.5rem",
        "4xl": "2rem",
      },
      backdropBlur: {
        xs: '2px',
      },
      boxShadow: {
        // Hard offset "sticker" shadows replace the old glows
        sticker: `4px 4px 0 0 ${INK}`,
        'sticker-lg': `7px 7px 0 0 ${INK}`,
        'sticker-sm': `2px 2px 0 0 ${INK}`,
        glass: `4px 4px 0 0 ${INK}`,
        'glass-lg': `6px 6px 0 0 ${INK}`,
        'neon-cyan': `3px 3px 0 0 ${INK}`,
        'neon-purple': `3px 3px 0 0 ${INK}`,
        'neon-emerald': `3px 3px 0 0 ${INK}`,
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "pulse-slow": {
          "50%": { opacity: ".7" },
        },
        "fade-in-up": {
          "0%": {
            opacity: "0",
            transform: "translateY(8px)",
          },
          "100%": {
            opacity: "1",
            transform: "translateY(0)",
          },
        },
        "shimmer": {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "glow": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "1" },
        },
        "slap": {
          "0%": { opacity: "0", transform: "translateY(-28px) scale(1.08) rotate(var(--tilt, 0deg))" },
          "60%": { opacity: "1", transform: "translateY(3px) scale(0.98) rotate(var(--tilt, 0deg))" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1) rotate(var(--tilt, 0deg))" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "pulse-slow": "pulse-slow 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "fade-in-up": "fade-in-up 0.5s ease-out",
        "shimmer": "shimmer 2s linear infinite",
        "glow": "glow 2s ease-in-out infinite",
        "slap": "slap 0.55s cubic-bezier(.2,.9,.3,1.2) both",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config

export default config;

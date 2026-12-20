'use client';

import { useRef, useState } from 'react';

const FILLS = ['#FFC21A', '#FF3D8B', '#00A396', '#7A90FF'];

/** Headline set as puffy sticker letters: each letter a festival colour with an ink extrusion; hover makes it jump. */
export function PuffyHeadline({ lines, id }: { lines: string[]; id?: string }) {
  let n = 0;
  return (
    <h1
      id={id}
      aria-label={lines.join(' ')}
      className="puffy select-none font-display font-black leading-[0.95] tracking-[-0.02em]"
      style={{ fontSize: 'clamp(3.1rem, 10.5vw, 6.6rem)' }}
    >
      {lines.map((line, li) => (
        <span key={li} className="block whitespace-nowrap" aria-hidden>
          {[...line].map((ch, ci) => {
            if (ch === ' ') return <span key={ci} className="inline-block w-[0.28em]" />;
            const fill = FILLS[n++ % FILLS.length];
            return (
              <span key={ci} className="puffy-letter" style={{ color: fill, ['--r' as string]: `${(ci % 2 ? 1 : -1) * (4 + (ci % 3) * 2)}deg` }}>
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </h1>
  );
}

type Sticker = { label: string; career: string; bg: string; x: number; y: number; r: number; shape?: 'pill' | 'circle' | 'tag' };

const STICKERS: Sticker[] = [
  { label: 'Python', career: 'Software developer', bg: 'bg-haldi', x: 4, y: 4, r: -8, shape: 'pill' },
  { label: 'Figma', career: 'UX designer', bg: 'bg-rani', x: 56, y: 0, r: 6, shape: 'tag' },
  { label: 'SQL', career: 'Data analyst', bg: 'bg-peacock-400', x: 64, y: 30, r: -4, shape: 'circle' },
  { label: 'Kali Linux', career: 'Cyber security expert', bg: 'bg-paper', x: 2, y: 34, r: 5, shape: 'tag' },
  { label: 'Unity', career: 'Game developer', bg: 'bg-bsky-300', x: 38, y: 60, r: -7, shape: 'pill' },
  { label: 'Excel', career: 'Business analyst', bg: 'bg-haldi-200', x: 2, y: 74, r: 9, shape: 'pill' },
];

/** A board of skill stickers. Drag them anywhere; tap one to ask about the career it leads to. */
export function StickerBoard({ onPick, disabled }: { onPick: (career: string) => void; disabled?: boolean }) {
  const [offsets, setOffsets] = useState<Record<number, { dx: number; dy: number }>>({});
  const [top, setTop] = useState<number | null>(null);
  const drag = useRef<{ i: number; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  return (
    <div className="relative h-[300px] sm:h-[360px] lg:h-full lg:min-h-[420px]" aria-label="Skill stickers: tap one to see where it leads">
      <p className="pointer-events-none absolute bottom-1 right-1 rotate-[-3deg] font-display text-sm font-bold text-ink/50" aria-hidden>
        drag me · tap me
      </p>
      {STICKERS.map((s, i) => {
        const o = offsets[i] || { dx: 0, dy: 0 };
        const shape =
          s.shape === 'circle'
            ? 'h-28 w-28 rounded-full grid place-items-center text-2xl'
            : s.shape === 'tag'
              ? 'rounded-xl px-5 py-3 text-2xl'
              : 'rounded-full px-6 py-3 text-2xl';
        return (
          <button
            key={s.label}
            type="button"
            disabled={disabled}
            aria-label={`${s.label}: see how to become a ${s.career.toLowerCase()}`}
            className={`sticker-drag absolute border-[3px] border-ink font-display font-extrabold text-ink shadow-sticker-lg ${s.bg} ${shape} disabled:cursor-wait`}
            style={{
              left: `${s.x}%`,
              top: `${s.y}%`,
              transform: `translate(${o.dx}px, ${o.dy}px) rotate(${s.r}deg)`,
              zIndex: top === i ? 20 : 10 - i,
              touchAction: 'none',
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { i, sx: e.clientX, sy: e.clientY, ox: o.dx, oy: o.dy, moved: false };
              setTop(i);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.i !== i) return;
              const dx = e.clientX - d.sx;
              const dy = e.clientY - d.sy;
              if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;
              if (d.moved) setOffsets((p) => ({ ...p, [i]: { dx: d.ox + dx, dy: d.oy + dy } }));
            }}
            onPointerUp={() => {
              const d = drag.current;
              drag.current = null;
              if (d && d.i === i && !d.moved) onPick(s.career);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onPick(s.career);
              }
            }}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

const CAREERS = [
  'Data Analyst',
  'डेटा एनालिस्ट',
  'UX Designer',
  'சாஃப்ட்வேர் டெவலப்பர்',
  'AI Engineer',
  'సైబర్ సెక్యూరిటీ నిపుణుడు',
  'Product Manager',
  'গেম ডেভেলপার',
  'क्लाउड इंजीनियर',
  'Web Developer',
  'டேட்டா சயின்டிஸ்ட்',
  'వెబ్ డెవలపర్',
  'Digital Marketer',
  'ডিজিটাল মার্কেটার',
];

/** Full-width ink band of careers in five Indian languages. Tap one to ask (the answer comes back in that language). */
export function CareerTicker({ onPick }: { onPick: (career: string) => void }) {
  const items = [...CAREERS, ...CAREERS];
  return (
    <div className="ticker group relative left-1/2 w-screen -translate-x-1/2 overflow-hidden border-y-[3px] border-ink bg-ink py-4">
      <ul className="ticker-track flex w-max items-center gap-6 group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]">
        {items.map((c, i) => (
          <li key={i} className="flex items-center gap-6" aria-hidden={i >= CAREERS.length || undefined}>
            <button
              type="button"
              tabIndex={i >= CAREERS.length ? -1 : 0}
              onClick={() => onPick(c)}
              className="whitespace-nowrap rounded-lg px-2 font-body text-2xl font-bold text-haldi hover:bg-haldi hover:text-ink sm:text-3xl"
            >
              {c}
            </button>
            <span className="text-2xl text-rani" aria-hidden>
              ✦
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Round rubber-stamp badge: tells students they can ask in their own language. Spins when hovered. */
export function LanguageStamp() {
  const text = 'Ask in हिंदी · தமிழ் · తెలుగు · বাংলা · English · ';
  return (
    <div
      className="lang-stamp absolute right-1 top-[48%] h-[4.5rem] w-[4.5rem] sm:left-[50%] sm:right-auto sm:top-[44%] sm:h-32 sm:w-32"
      role="img"
      aria-label="Ask in Hindi, Tamil, Telugu, Bengali or English"
    >
      <svg viewBox="0 0 120 120" className="h-full w-full overflow-visible" aria-hidden>
        <defs>
          <path id="stamp-circle" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
        </defs>
        <circle cx="60" cy="60" r="57" fill="#FF3D8B" stroke="#1B1446" strokeWidth="3" />
        <circle cx="60" cy="60" r="31" fill="#FFFFFF" stroke="#1B1446" strokeWidth="3" />
        <text className="lang-stamp-ring" fontSize="11.5" fontWeight="700" fill="#1B1446" letterSpacing="0.3">
          <textPath href="#stamp-circle" textLength="272">
            {text}
          </textPath>
        </text>
        <text x="60" y="67" textAnchor="middle" fontSize="22" fontWeight="800" fill="#1B1446" fontFamily="var(--font-unbounded), sans-serif">
          अ
        </text>
      </svg>
    </div>
  );
}

/** Logo badge: a tilted haldi tile with भ. */
export function BhaBadge({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`grid h-10 w-10 -rotate-6 place-items-center rounded-xl border-[2.5px] border-ink bg-haldi font-display text-xl font-black text-ink shadow-sticker-sm transition-transform ${className}`}
    >
      भ
    </span>
  );
}

/** Kept for older imports: renders the भ badge. */
export function ChakraTile({ className = '' }: { className?: string }) {
  return <BhaBadge className={className} />;
}

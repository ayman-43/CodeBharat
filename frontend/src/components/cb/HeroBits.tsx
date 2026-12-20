import { useRef, useState } from "react";

const FILLS = ["#FFC21A", "#FF3D8B", "#00A396", "#7A90FF"];

/** CodeBharat puffy 3D sticker headline */
export function PuffyHeadline({ lines, id }: { lines: string[]; id?: string }) {
  let n = 0;
  return (
    <h1
      id={id}
      aria-label={lines.join(" ")}
      className="select-none font-display font-black leading-[0.96] tracking-[-0.02em]"
      style={{ fontSize: "clamp(2.8rem, 9.2vw, 5.8rem)" }}
    >
      {lines.map((line, li) => (
        <span key={li} className="block whitespace-nowrap" aria-hidden>
          {[...line].map((ch, ci) => {
            if (ch === " ") return <span key={ci} className="inline-block w-[0.26em]" />;
            const fill = FILLS[n++ % FILLS.length];
            return (
              <span
                key={ci}
                className="puffy-letter"
                style={{ color: fill, ["--r" as any]: `${(ci % 2 ? 1 : -1) * (4 + (ci % 3) * 2)}deg` }}
              >
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </h1>
  );
}

const STICKERS = [
  { label: "Python", career: "Data Scientist", bg: "bg-haldi", x: 4, y: 4, r: -8, shape: "pill" },
  { label: "FastAPI", career: "Backend Developer", bg: "bg-rani", x: 54, y: 2, r: 6, shape: "tag" },
  { label: "SQL", career: "Data Analyst", bg: "bg-peacock-400", x: 64, y: 34, r: -4, shape: "circle" },
  { label: "PyTorch", career: "AI Engineer", bg: "bg-paper", x: 4, y: 38, r: 5, shape: "tag" },
  { label: "React", career: "Full-Stack Developer", bg: "bg-bsky-300", x: 38, y: 64, r: -7, shape: "pill" },
  { label: "Docker", career: "DevOps Engineer", bg: "bg-haldi-200", x: 2, y: 74, r: 8, shape: "pill" },
];

/** Draggable & clickable skill sticker board from CodeBharat */
export function StickerBoard({ onPick }: { onPick: (career: string) => void }) {
  const [offsets, setOffsets] = useState<Record<number, { dx: number; dy: number }>>({});
  const [top, setTop] = useState<number | null>(null);
  const drag = useRef<{ i: number; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);

  return (
    <div className="relative h-[300px] sm:h-[360px] lg:h-full lg:min-h-[410px]" aria-label="Skill stickers: drag or tap one">
      <p className="pointer-events-none absolute bottom-1 right-1 -rotate-3 font-display text-xs font-bold text-ink/50" aria-hidden>
        drag me · tap me
      </p>
      {STICKERS.map((s, i) => {
        const o = offsets[i] || { dx: 0, dy: 0 };
        const shape =
          s.shape === "circle"
            ? "h-24 w-24 sm:h-28 sm:w-28 rounded-full grid place-items-center text-xl sm:text-2xl"
            : s.shape === "tag"
              ? "rounded-xl px-5 py-2.5 text-xl sm:text-2xl"
              : "rounded-full px-6 py-2.5 text-xl sm:text-2xl";
        return (
          <button
            key={s.label}
            type="button"
            className={`sticker-drag absolute border-[3px] border-ink font-display font-extrabold text-ink shadow-sticker-lg ${s.bg} ${shape}`}
            style={{
              left: `${s.x}%`,
              top: `${s.y}%`,
              transform: `translate(${o.dx}px, ${o.dy}px) rotate(${s.r}deg)`,
              zIndex: top === i ? 20 : 10 - i,
              touchAction: "none",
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
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

const CAREERS = [
  "Data Scientist",
  "डेटा एनालिस्ट",
  "AI Engineer",
  "ಸಾಫ್ಟ್‌ವೇರ್ ಇಂಜಿನಿಯರ್",
  "Full-Stack Dev",
  "क्लाउड इंजीनियर",
  "Cybersecurity Analyst",
  "DevOps Engineer",
  "ಡೇಟಾ ಸೈಂಟಿಸ್ಟ್",
  "Backend Developer",
  "ML Engineer",
];

/** Full-width ink band ticker from CodeBharat */
export function CareerTicker({ onPick }: { onPick: (career: string) => void }) {
  const items = [...CAREERS, ...CAREERS];
  return (
    <div className="relative left-1/2 w-screen -translate-x-1/2 overflow-hidden border-y-[3px] border-ink bg-ink py-4">
      <ul className="ticker-track flex w-max items-center gap-6 hover:[animation-play-state:paused]">
        {items.map((c, i) => (
          <li key={i} className="flex items-center gap-6" aria-hidden={i >= CAREERS.length || undefined}>
            <button
              type="button"
              onClick={() => onPick(c)}
              className="whitespace-nowrap rounded-lg px-2 font-body text-xl font-bold text-haldi hover:bg-haldi hover:text-ink sm:text-2xl transition"
            >
              {c}
            </button>
            <span className="text-xl text-rani" aria-hidden>✦</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Spinning rubber-stamp badge */
export function LanguageStamp() {
  const text = "Ask in हिंदी · ಕನ್ನಡ · English · Proof Over Pedigree · ";
  return (
    <div
      className="lang-stamp hidden sm:block absolute right-0 top-[42%] h-28 w-28"
      role="img"
      aria-label="Ask in Hindi, Kannada, or English"
    >
      <svg viewBox="0 0 120 120" className="h-full w-full overflow-visible" aria-hidden>
        <defs>
          <path id="sb-stamp-circle" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
        </defs>
        <circle cx="60" cy="60" r="57" fill="#FF3D8B" stroke="#1B1446" strokeWidth="3" />
        <circle cx="60" cy="60" r="31" fill="#FFFFFF" stroke="#1B1446" strokeWidth="3" />
        <text fontSize="9.8" fontWeight="700" fill="#1B1446" letterSpacing="0.3">
          <textPath href="#sb-stamp-circle" textLength="272">
            {text}
          </textPath>
        </text>
        <text x="60" y="67" textAnchor="middle" fontSize="22" fontWeight="800" fill="#1B1446" fontFamily="Unbounded, sans-serif">
          अ
        </text>
      </svg>
    </div>
  );
}

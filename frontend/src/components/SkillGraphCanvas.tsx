import { useState } from "react";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";

interface SkillNode {
  slug: string;
  name: string;
  domain_slug: string;
  description: string;
  score: number;
  declared_score?: number;
  target_score?: number;
  in_resume?: boolean;
  confidence: number;
  evidence_count: number;
  status: string;
  prerequisites: string[];
  missing_prerequisites: string[];
  unlocks: string[];
  career_unlocks: string[];
  last_evidence: string;
  x: number;
  y: number;
}

interface SkillEdge {
  from: string;
  to: string;
}

// CodeBharat Festival Sticker Palette for DAG Nodes
const NODE_THEME: Record<string, { bg: string; ring: string; badge: string }> = {
  mastered: { bg: "#CCF0ED", ring: "#00A396", badge: "Mastered" },
  developing: { bg: "#DCE2FF", ring: "#4F6BFF", badge: "Developing" },
  weak: { bg: "#FFF1C2", ring: "#FFC21A", badge: "Needs Practice" },
  self_reported: { bg: "#FFD6E7", ring: "#FF3D8B", badge: "Profile Claim" },
  unverified: { bg: "#FFFFFF", ring: "#9490AA", badge: "Unverified" },
};

export function SkillGraphCanvas({ nodes, edges }: { nodes: SkillNode[]; edges: SkillEdge[] }) {
  const [selected, setSelected] = useState<SkillNode | null>(nodes.find((n) => n.evidence_count > 0) || nodes[0] || null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);

  const bySlug = new Map(nodes.map((n) => [n.slug, n]));
  const maxX = Math.max(980, ...nodes.map((n) => n.x + 170));
  const maxY = Math.max(520, ...nodes.map((n) => n.y + 110));
  const activeSlug = hovered || selected?.slug;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      <div className="xl:col-span-2 sb-card overflow-hidden flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-[2.5px] border-ink bg-paper px-4 py-2.5 text-xs font-bold">
          <div className="flex flex-wrap gap-3">
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border-2 border-ink bg-peacock-300" /> Mastered</span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border-2 border-ink bg-bsky-200" /> Developing</span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border-2 border-ink bg-haldi" /> Weak</span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border-2 border-dashed border-ink bg-rani-200" /> Profile Claim</span>
            <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-full border-2 border-ink bg-paper" /> Unverified</span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.15).toFixed(2)))} className="p-1.5 rounded-lg border-2 border-ink bg-paper hover:bg-haldi"><ZoomOut className="h-3.5 w-3.5" /></button>
            <span className="font-mono w-10 text-center text-[11px]">{Math.round(zoom * 100)}%</span>
            <button onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.15).toFixed(2)))} className="p-1.5 rounded-lg border-2 border-ink bg-paper hover:bg-haldi"><ZoomIn className="h-3.5 w-3.5" /></button>
            <button onClick={() => setZoom(1)} className="p-1.5 rounded-lg border-2 border-ink bg-paper hover:bg-haldi"><RotateCcw className="h-3.5 w-3.5" /></button>
          </div>
        </div>

        <div className="overflow-auto graph-paper p-2">
          <svg
            viewBox={`0 0 ${maxX} ${maxY}`}
            style={{ width: `${Math.round(100 * zoom)}%`, minWidth: "780px" }}
            className="h-[500px] transition-all duration-200"
          >
            <defs>
              <marker id="cb-arrow" markerWidth="8" markerHeight="8" refX="7" refY="3.5" orient="auto">
                <polygon points="0 0, 8 3.5, 0 7" fill="#1B1446" />
              </marker>
              <marker id="cb-arrow-hi" markerWidth="8" markerHeight="8" refX="7" refY="3.5" orient="auto">
                <polygon points="0 0, 8 3.5, 0 7" fill="#FF3D8B" />
              </marker>
            </defs>

            {edges.map((e, i) => {
              const from = bySlug.get(e.from);
              const to = bySlug.get(e.to);
              if (!from || !to) return null;
              const x1 = from.x + 84;
              const y1 = from.y;
              const x2 = to.x - 86;
              const y2 = to.y;
              const cx = (x1 + x2) / 2;
              const pathD = `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`;
              const isHighlight = activeSlug && (activeSlug === e.from || activeSlug === e.to);
              const isDim = activeSlug && !isHighlight;
              return (
                <g key={i}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={isHighlight ? "#FF3D8B" : "#1B1446"}
                    strokeWidth={isHighlight ? 3 : 1.7}
                    strokeOpacity={isDim ? 0.18 : 0.9}
                    markerEnd={isHighlight ? "url(#cb-arrow-hi)" : "url(#cb-arrow)"}
                  />
                  {isHighlight && (
                    <path d={pathD} fill="none" stroke="#FFC21A" strokeWidth="2.2" strokeDasharray="6 10" strokeLinecap="round">
                      <animate attributeName="stroke-dashoffset" from="32" to="0" dur="1.1s" repeatCount="indefinite" />
                    </path>
                  )}
                </g>
              );
            })}

            {nodes.map((n) => {
              const th = NODE_THEME[n.status] || NODE_THEME.unverified;
              const isSel = selected?.slug === n.slug;
              const isRel = activeSlug && (activeSlug === n.slug || n.prerequisites.includes(activeSlug) || n.unlocks.includes(activeSlug));
              const pct = n.evidence_count > 0 ? n.score : n.declared_score || 0;
              const r = 17;
              const circ = 2 * Math.PI * r;
              const offset = circ * (1 - Math.max(0, Math.min(100, pct)) / 100);

              return (
                <g
                  key={n.slug}
                  transform={`translate(${n.x - 82}, ${n.y - 32})`}
                  className="cursor-pointer transition-opacity duration-200"
                  opacity={activeSlug && !isRel ? 0.32 : 1}
                  onMouseEnter={() => setHovered(n.slug)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setSelected(n)}
                >
                  {/* Hard Offset Sticker Shadow */}
                  <rect x={isSel ? 5 : 4} y={isSel ? 5 : 4} width="164" height="64" rx="14" fill="#1B1446" />
                  <rect
                    width="164"
                    height="64"
                    rx="14"
                    fill={th.bg}
                    stroke="#1B1446"
                    strokeWidth={isSel ? 3 : 2.3}
                    strokeDasharray={n.status === "self_reported" ? "6 3" : undefined}
                  />
                  {/* Radial Progress Ring */}
                  <g transform="translate(28, 32)">
                    <circle r={r} fill="#FFFFFF" stroke="#1B1446" strokeWidth="1.6" />
                    <circle
                      r={r}
                      fill="none"
                      stroke={th.ring}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={offset}
                      transform="rotate(-90)"
                    />
                    <text y="3.5" textAnchor="middle" fill="#1B1446" fontSize="9.5" fontWeight="800" fontFamily="JetBrains Mono, monospace">
                      {pct > 0 ? Math.round(pct) : "—"}
                    </text>
                  </g>
                  <text x="54" y="25" fill="#1B1446" fontSize="11.5" fontWeight="800">
                    {n.name.length > 13 ? n.name.slice(0, 12) + "…" : n.name}
                  </text>
                  <text x="54" y="40" fill="#1B1446" opacity="0.78" fontSize="9.5" fontWeight="700">
                    {th.badge}
                  </text>
                  <text x="54" y="53" fill="#1B1446" opacity="0.6" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                    {n.target_score ? `Target: ${Math.round(n.target_score)}` : n.domain_slug.slice(0, 13)}
                  </text>
                  {n.in_resume && (
                    <circle cx="151" cy="13" r="6" fill="#FFC21A" stroke="#1B1446" strokeWidth="1.5">
                      <title>Present in verified uploaded resume</title>
                    </circle>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Inspector Sticker Card */}
      <div className="sb-card p-5 space-y-4">
        {selected ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-block rounded-full border-2 border-ink bg-haldi px-2.5 py-0.5 text-[10px] font-display font-bold uppercase">
                  {NODE_THEME[selected.status]?.badge || "Skill"}
                </span>
                <h3 className="text-xl font-extrabold mt-2">{selected.name}</h3>
                <p className="text-xs font-medium text-ink/70 mt-1">{selected.description}</p>
              </div>
              {selected.in_resume && (
                <span className="rounded-full border-2 border-ink bg-peacock-200 px-2 py-0.5 text-[10px] font-bold shrink-0">
                  In Resume
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border-2 border-ink bg-peacock-100 p-2.5">
                <div className="text-[10px] font-bold">Verified</div>
                <div className="text-lg font-black font-mono">{selected.score}</div>
              </div>
              <div className="rounded-xl border-2 border-ink bg-rani-100 p-2.5">
                <div className="text-[10px] font-bold">Claimed</div>
                <div className="text-lg font-black font-mono">{selected.declared_score || "—"}</div>
              </div>
              <div className="rounded-xl border-2 border-ink bg-bsky-100 p-2.5">
                <div className="text-[10px] font-bold">Target</div>
                <div className="text-lg font-black font-mono">{selected.target_score || "—"}</div>
              </div>
            </div>

            <div>
              <div className="text-xs font-bold mb-1">Evidence Confidence ({selected.evidence_count} record(s))</div>
              <div className="h-3 rounded-full border-2 border-ink bg-stone overflow-hidden mb-2">
                <div className="h-full bg-peacock" style={{ width: `${Math.round(selected.confidence * 100)}%` }} />
              </div>
              <p className="text-xs rounded-xl border-2 border-ink bg-stone p-3 font-medium">
                {selected.last_evidence}
              </p>
            </div>

            {selected.missing_prerequisites.length > 0 && (
              <div>
                <div className="text-xs font-bold mb-1">Prerequisite Gaps</div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.missing_prerequisites.map((p) => (
                    <span key={p} className="rounded-lg border-2 border-ink bg-haldi-200 px-2 py-0.5 text-xs font-bold">{p}</span>
                  ))}
                </div>
              </div>
            )}

            {selected.unlocks.length > 0 && (
              <div>
                <div className="text-xs font-bold mb-1">Unlocks Downstream</div>
                <div className="flex flex-wrap gap-1.5">
                  {selected.unlocks.map((u) => (
                    <span key={u} className="rounded-lg border-2 border-ink bg-bsky-100 px-2 py-0.5 text-xs font-bold">{u}</span>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="text-sm font-medium text-ink/70">Hover or tap any sticker node to inspect prerequisites and career unlocks.</p>
        )}
      </div>
    </div>
  );
}

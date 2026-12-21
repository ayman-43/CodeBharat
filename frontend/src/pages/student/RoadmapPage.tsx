import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Compass, ExternalLink, Loader2, Play, X, Youtube } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function RoadmapPage() {
  const qc = useQueryClient();
  const [roleSlug, setRoleSlug] = useState("data-scientist");
  const [weeks, setWeeks] = useState(4);
  const [busy, setBusy] = useState(false);
  const [ytMap, setYtMap] = useState<Record<string, any[]>>({});
  const [ytLoading, setYtLoading] = useState<Record<string, boolean>>({});
  const [playerVideo, setPlayerVideo] = useState<any>(null);

  const { data: roles = [] } = useQuery<any[]>({ queryKey: ["roles"], queryFn: () => apiFetch("/api/student/roles") });
  const { data: activeData } = useQuery<any>({ queryKey: ["active-roadmap"], queryFn: () => apiFetch("/api/student/roadmap/active") });
  const rm = activeData?.roadmap;
  const selectedRole = roles.find((r) => r.slug === roleSlug) || roles[0];

  const generate = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/student/roadmap/generate", { method: "POST", body: JSON.stringify({ role_slug: roleSlug, duration_weeks: weeks }) });
      setYtMap({});
      qc.invalidateQueries({ queryKey: ["active-roadmap"] });
      qc.invalidateQueries({ queryKey: ["student-dashboard"] });
    } finally { setBusy(false); }
  };

  const toggleTask = async (id: string) => {
    await apiFetch(`/api/student/roadmap/tasks/${id}`, { method: "PATCH" });
    qc.invalidateQueries({ queryKey: ["active-roadmap"] });
    qc.invalidateQueries({ queryKey: ["student-dashboard"] });
  };

  const loadYouTube = async (task: any) => {
    setYtLoading((m) => ({ ...m, [task.id]: true }));
    try {
      const skill = task.skill_slug || "python";
      const res = await apiFetch(`/api/student/roadmap/tutorials?skill=${encodeURIComponent(skill)}&max_results=3`);
      setYtMap((m) => ({ ...m, [task.id]: res.videos || [] }));
    } finally {
      setYtLoading((m) => ({ ...m, [task.id]: false }));
    }
  };

  return (
    <PortalShell title="Skill Gap Analysis & Personalized Roadmap" subtitle="Week-by-week learning path with live YouTube Data API v3 tutorials, free docs & mini-projects">
      <div className="space-y-6">
        <div className="sb-card p-5 flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[220px]">
            <label className="text-xs font-semibold text-slate-500">Target Job Role</label>
            <select className="sb-input mt-1" value={roleSlug} onChange={(e) => setRoleSlug(e.target.value)}>
              {roles.map((r) => (
                <option key={r.slug} value={r.slug}>{r.title} ({r.coverage_pct}% ready · {r.salary_range_inr})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500">Duration</label>
            <select className="sb-input mt-1 w-32" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
              <option value={4}>4 Weeks</option>
              <option value={6}>6 Weeks</option>
              <option value={8}>8 Weeks</option>
            </select>
          </div>
          <button onClick={generate} disabled={busy} className="sb-btn-primary">
            <Compass className="h-4 w-4" /> Generate Adaptive Roadmap
          </button>
        </div>

        {selectedRole && (
          <div className="sb-card p-5 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div>
                <h2 className="font-bold">Skill Gap Matrix — {selectedRole.title}</h2>
                <p className="text-xs text-slate-500">{selectedRole.description}</p>
              </div>
              <span className="text-xl font-extrabold font-mono text-cyan-500">{selectedRole.coverage_pct}% Coverage</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {(selectedRole.comparison || []).map((c: any) => (
                <div key={c.skill_slug} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between font-bold">
                    <span>{c.skill_name}</span>
                    <span className="font-mono">{c.current_score} / {c.required_score}</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full ${c.gap === 0 ? "bg-emerald-500" : c.current_score > 0 ? "bg-cyan-500" : "bg-amber-500"}`}
                      style={{ width: `${Math.min(100, (c.current_score / c.required_score) * 100)}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500">{c.gap > 0 ? `Gap: ${c.gap} pts` : "Target met!"}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {rm && (
          <div className="space-y-3">
            <h2 className="font-bold text-base">Active {rm.duration_weeks}-Week Roadmap — {rm.role_title}</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {rm.tasks.map((t: any) => {
                const videos = ytMap[t.id];
                const loadingYt = ytLoading[t.id];
                return (
                  <div key={t.id} className={`sb-card p-5 space-y-3 border ${t.is_completed ? "border-emerald-500/40" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-mono uppercase text-indigo-500 dark:text-cyan-400">Week {t.week_number}</span>
                        <h3 className={`font-bold text-sm mt-0.5 ${t.is_completed ? "line-through opacity-70" : ""}`}>{t.title}</h3>
                      </div>
                      <button onClick={() => toggleTask(t.id)} className="shrink-0 text-emerald-500 hover:scale-105 transition" aria-label="Toggle task complete">
                        {t.is_completed ? <CheckCircle2 className="h-6 w-6" /> : <Circle className="h-6 w-6 text-slate-400" />}
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{t.objective}</p>
                    <div className="text-xs space-y-1">
                      <div><b>Practice:</b> {t.practice_task}</div>
                      <div><b>Mini-project:</b> {t.mini_project}</div>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {(t.resources || []).map((res: any) => (
                        <a key={res.url} href={res.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium hover:border-indigo-500">
                          {res.title} <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                      <button
                        type="button"
                        onClick={() => loadYouTube(t)}
                        disabled={loadingYt}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-500 hover:bg-rose-500/20 transition"
                      >
                        {loadingYt ? <Loader2 className="h-3 w-3 animate-spin" /> : <Youtube className="h-3.5 w-3.5" />}
                        {videos ? "Refresh YouTube Tutorials" : "Watch YouTube Tutorials"}
                      </button>
                    </div>

                    {videos && videos.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="text-[11px] font-bold text-rose-500 flex items-center gap-1"><Youtube className="h-3.5 w-3.5" /> Curated YouTube Tutorials</div>
                        <div className="space-y-2">
                          {videos.map((v) => (
                            <div key={v.video_id} className="flex gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-2 items-center">
                              <img src={v.thumbnail_url} alt={v.title} className="w-24 h-14 rounded-lg object-cover shrink-0 bg-slate-900" />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold line-clamp-2">{v.title}</div>
                                <div className="text-[10px] text-slate-500">{v.channel}</div>
                                <div className="flex gap-2 mt-1">
                                  <button onClick={() => setPlayerVideo(v)} className="text-[10px] font-bold text-rose-500 hover:underline inline-flex items-center gap-0.5">
                                    <Play className="h-2.5 w-2.5" /> Play Inline
                                  </button>
                                  <a href={v.watch_url} target="_blank" rel="noreferrer" className="text-[10px] text-indigo-400 hover:underline">Open YouTube</a>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Inline YouTube Tutorial Modal */}
        {playerVideo && (
          <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPlayerVideo(null)}>
            <div className="w-full max-w-3xl sb-card overflow-hidden" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <div className="font-bold text-sm truncate">{playerVideo.title}</div>
                  <div className="text-[11px] text-slate-500">{playerVideo.channel}</div>
                </div>
                <button onClick={() => setPlayerVideo(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
              </div>
              <div className="aspect-video bg-black">
                <iframe
                  className="w-full h-full"
                  src={playerVideo.embed_url}
                  title={playerVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}

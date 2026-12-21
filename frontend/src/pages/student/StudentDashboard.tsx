import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, Award, Compass, ExternalLink, Flame, FolderGit2, Newspaper, ShieldCheck, Target } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";
import { cn, statusColor } from "../../lib/utils";

export default function StudentDashboard() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["student-dashboard"],
    queryFn: () => apiFetch("/api/student/dashboard"),
  });
  const { data: techNews } = useQuery<any>({
    queryKey: ["dashboard-tech-news"],
    queryFn: () => apiFetch("/api/market/tech-news?max_results=6"),
    staleTime: 15 * 60 * 1000,
  });

  if (isLoading) {
    return <PortalShell title="Dashboard"><div className="sb-card p-8 text-sm text-slate-500">Loading your verified skill profile…</div></PortalShell>;
  }
  if (error || !data) {
    return <PortalShell title="Dashboard"><div className="sb-card p-6 text-sm text-rose-400">Failed to load dashboard.</div></PortalShell>;
  }

  const m = data.metrics;
  return (
    <PortalShell
      title={`Welcome back, ${data.profile.full_name.split(" ")[0]}`}
      subtitle={`Primary Domain: ${(data.profile.primary_domain || "Unselected").replace(/-/g, " ").toUpperCase()} · Target: ${(data.profile.target_roles || []).join(", ")}`}
    >
      <div className="space-y-6">
        {/* KPI Row — clean, zero clutter */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Job Readiness", value: `${data.profile.job_readiness_score}%`, sub: (data.profile.target_roles || [])[0] || "Role", icon: Target, bg: "bg-peacock-200" },
            { label: "Avg Skill Score", value: `${m.overall_skill_score}/100`, sub: `${m.verified_skill_count} evidence-backed`, icon: ShieldCheck, bg: "bg-bsky-200" },
            { label: "Project Quality", value: `${m.avg_project_quality}/100`, sub: `${m.projects_analyzed} analyzed report(s)`, icon: FolderGit2, bg: "bg-rani-200" },
            { label: "XP / Streak", value: `Lv ${m.level} · ${m.xp} XP`, sub: `${m.streak_days}-day streak`, icon: Flame, bg: "bg-haldi-200" },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className={`sb-card p-5 space-y-1.5 ${k.bg}`}>
                <div className="flex items-center justify-between text-xs font-bold text-ink/75">
                  <span>{k.label}</span>
                  <Icon className="h-4 w-4 text-ink" />
                </div>
                <div className="text-2xl font-display font-black font-mono text-ink">{k.value}</div>
                <div className="text-[11px] font-semibold text-ink/70 truncate">{k.sub}</div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Verified Skills Chart */}
          <div className="lg:col-span-2 sb-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-base">Evidence-Backed Skill Profile</h2>
                <p className="text-xs text-slate-500">Calculated strictly from inspected code, assessments, vivas & interviews</p>
              </div>
              <Link to="/student/skill-graph" className="text-xs font-semibold text-indigo-500 hover:underline flex items-center gap-1">
                Explore Skill Graph <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {data.top_skills.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.top_skills}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="score" fill="#00A396" stroke="#1B1446" strokeWidth={2} radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500">
                No verified skills yet. <Link to="/student/projects" className="text-indigo-500 underline">Analyze a GitHub repo</Link> or take an adaptive assessment!
              </div>
            )}
          </div>

          {/* Active Roadmap */}
          <div className="sb-card p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-500 dark:text-cyan-400">
                <Compass className="h-4 w-4" /> Current Learning Roadmap
              </div>
              {data.active_roadmap ? (
                <>
                  <h3 className="text-lg font-bold">{data.active_roadmap.role_title}</h3>
                  <div className="text-xs text-slate-500">
                    Progress: {data.active_roadmap.completed_tasks}/{data.active_roadmap.total_tasks} weekly milestones
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500"
                      style={{
                        width: `${Math.round((data.active_roadmap.completed_tasks / Math.max(1, data.active_roadmap.total_tasks)) * 100)}%`,
                      }}
                    />
                  </div>
                  {data.active_roadmap.next_task && (
                    <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3 text-xs">
                      <div className="font-semibold text-indigo-500 dark:text-cyan-400">Week {data.active_roadmap.next_task.week} Focus</div>
                      <div className="mt-0.5">{data.active_roadmap.next_task.title}</div>
                    </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-500">Generate a personalized week-by-week roadmap for your target role.</p>
              )}
            </div>
            <div className="flex gap-2">
              <Link to="/student/roadmap" className="sb-btn-primary flex-1 text-xs">Open Roadmap</Link>
              <Link to="/student/passport" className="sb-btn-secondary text-xs"><Award className="h-4 w-4" /></Link>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Opportunities */}
          <div className="sb-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">Recommended Opportunities</h2>
              <Link to="/student/opportunities" className="text-xs text-indigo-500 hover:underline">View all</Link>
            </div>
            <div className="space-y-2.5">
              {data.recommended_opportunities.map((o: any) => (
                <div key={o.job_id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm truncate">{o.title}</div>
                    <div className="text-xs text-slate-500 truncate">{o.company_name} · {o.stipend_or_salary}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", statusColor(o.category))}>
                      {o.category.replace("_", " ")}
                    </span>
                    <span className="font-mono text-xs font-bold">{o.match_score}%</span>
                  </div>
                </div>
              ))}
              {data.recommended_opportunities.length === 0 && (
                <p className="text-xs text-slate-500">Analyze a project or complete an assessment to unlock tailored matches.</p>
              )}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold">Recent Activity</h2>
            <div className="space-y-2">
              {data.recent_activity.map((ev: any, i: number) => (
                <div key={i} className="flex items-center justify-between rounded-xl border-2 border-ink/15 bg-stone px-3 py-2 text-xs">
                  <span className="truncate font-medium">{ev.reason}</span>
                  <span className="font-mono font-bold shrink-0 ml-2" style={{ color: "#00A396" }}>+{ev.points} XP</span>
                </div>
              ))}
              {data.recent_activity.length === 0 && (
                <p className="text-xs text-ink/60">Complete an analysis, viva, or assessment to start logging verified milestones.</p>
              )}
            </div>
          </div>
        </div>

        {/* Tech-Only Live News Section with Images */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-extrabold flex items-center gap-2">
                <Newspaper className="h-5 w-5" style={{ color: "#FF3D8B" }} /> Live Tech News
              </h2>
              <p className="text-xs text-ink/65">Strictly technology, AI, software engineering &amp; data science updates</p>
            </div>
            {techNews?.source && (
              <span className="rounded-full border-2 border-ink bg-haldi-200 px-3 py-0.5 text-[10px] font-bold uppercase">
                Source: {techNews.source}
              </span>
            )}
          </div>
          {(techNews?.articles || []).length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {techNews.articles.map((art: any, idx: number) => (
                <a
                  key={`${art.url}-${idx}`}
                  href={art.url}
                  target="_blank"
                  rel="noreferrer"
                  className="sb-card overflow-hidden flex flex-col hover:-translate-y-1 transition-transform"
                >
                  <div className="h-40 w-full border-b-[2.5px] border-ink bg-stone overflow-hidden relative">
                    <img
                      src={art.image_url}
                      alt={art.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src =
                          "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=70";
                      }}
                    />
                    <span
                      className="absolute top-2.5 left-2.5 rounded-full border-2 border-ink px-2.5 py-0.5 text-[10px] font-display font-bold uppercase"
                      style={{ backgroundColor: "#FFC21A", color: "#1B1446" }}
                    >
                      {art.category || "Tech"}
                    </span>
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-sm leading-snug line-clamp-2">{art.title}</h3>
                      <p className="text-xs text-ink/70 mt-1.5 line-clamp-2">{art.summary}</p>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold pt-2 border-t-2 border-ink/10">
                      <span className="font-mono text-ink/65 truncate">{art.source}</span>
                      <span className="inline-flex items-center gap-1 shrink-0" style={{ color: "#4F6BFF" }}>
                        Read <ExternalLink className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <div className="sb-card p-6 text-xs text-ink/60">Loading live tech news feed…</div>
          )}
        </section>
      </div>
    </PortalShell>
  );
}

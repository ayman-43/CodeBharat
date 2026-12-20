import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Globe, Loader2, Radar, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function MarketRadarPage() {
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const { data } = useQuery<any>({ queryKey: ["market-radar"], queryFn: () => apiFetch("/api/market/radar") });
  const { data: liveJobs } = useQuery<any>({ queryKey: ["tavily-live-jobs"], queryFn: () => apiFetch("/api/market/live-jobs") });

  const refreshLive = async () => {
    setRefreshing(true);
    try {
      await apiFetch("/api/market/live-jobs/refresh", { method: "POST", body: JSON.stringify({}) });
      qc.invalidateQueries({ queryKey: ["tavily-live-jobs"] });
    } finally { setRefreshing(false); }
  };

  return (
    <PortalShell title="Live Industry Skill Demand Radar" subtitle="Compare market demand against your verified abilities to prioritize highest-ROI skills">
      <div className="space-y-6">
        {data?.transparency_note && (
          <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
            {data.transparency_note}
          </div>
        )}

        <div className="sb-card p-5 space-y-3 border-cyan-500/30">
          <div className="flex flex-wrap justify-between items-center gap-2">
            <div>
              <h2 className="font-bold text-sm flex items-center gap-2 text-cyan-500">
                <Globe className="h-4 w-4" /> Real-Time Job Updates via Tavily ({(liveJobs?.jobs || []).length})
              </h2>
              <p className="text-[11px] text-slate-500">Source: {liveJobs?.source || "loading"} · matched against your Profile goal, verified skills & resume.</p>
            </div>
            <button onClick={refreshLive} disabled={refreshing} className="sb-btn-secondary text-xs py-1.5">
              {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Refresh Live Feed
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {(liveJobs?.jobs || []).slice(0, 6).map((j: any) => (
              <a key={j.id} href={j.url} target="_blank" rel="noreferrer" className="rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500 p-3 text-xs space-y-1 transition block">
                <div className="font-bold line-clamp-1 flex justify-between gap-2"><span>{j.title}</span><ExternalLink className="h-3 w-3 shrink-0 opacity-60" /></div>
                <div className="text-[10px] font-mono text-indigo-400">{j.source_domain} · {j.match_pct}% match</div>
                <p className="text-slate-500 line-clamp-2 text-[11px]">{j.snippet}</p>
              </a>
            ))}
          </div>
        </div>

        {data?.top_roi_skills?.length > 0 && (
          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-2"><Radar className="h-4 w-4 text-cyan-500" /> Highest-ROI Skills to Close Next</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {data.top_roi_skills.map((s: any) => (
                <div key={`${s.domain_slug}-${s.slug}`} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span>{s.skill}</span>
                    <span className="text-emerald-500 font-mono">{s.growth_yoy} YoY</span>
                  </div>
                  <div className="text-slate-500">Demand: {s.demand_pct}% · Your verified score: {s.student_score}/100</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {(data?.snapshots || []).map((sn: any) => (
          <div key={sn.domain_slug} className="sb-card p-5 space-y-4">
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div>
                <h2 className="font-bold text-lg capitalize">{sn.domain_slug.replace(/-/g, " ")} — {sn.open_roles_estimate.toLocaleString()} est. open roles</h2>
                <div className="text-[11px] text-slate-500">Source: {sn.source} · Last updated: {sn.last_updated}</div>
              </div>
              <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-500">{sn.salary_range_inr}</span>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sn.demanded_skills}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                  <XAxis dataKey="skill" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="demand_pct" name="Market Demand %" fill="#06b6d4" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="student_score" name="Your Verified Score" fill="#6366f1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap gap-1.5 text-xs">
              <span className="text-slate-500 mr-1">Emerging:</span>
              {(sn.emerging_tech || []).map((t: string) => (
                <span key={t} className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-indigo-400">{t}</span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </PortalShell>
  );
}

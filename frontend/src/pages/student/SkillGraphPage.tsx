import { useQuery } from "@tanstack/react-query";
import { Compass, Layers, Radar as RadarIcon } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PortalShell } from "../../components/layout/PortalShell";
import { SkillGraphCanvas } from "../../components/SkillGraphCanvas";
import { apiFetch } from "../../lib/api";

export default function SkillGraphPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["student-skill-graph"],
    queryFn: () => apiFetch("/api/student/skill-graph"),
  });

  return (
    <PortalShell
      title="Interactive AI Skill Graph & Competency Map"
      subtitle="100% real data combining inspected repos, assessments, vivas, uploaded resume & Profile claims vs. target role benchmarks"
    >
      {isLoading || !data ? (
        <div className="sb-card p-8 text-sm text-slate-500">Building your DAG skill graph…</div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: "Mastered", val: data.summary.mastered, cls: "text-emerald-500" },
              { label: "Developing", val: data.summary.developing, cls: "text-cyan-500" },
              { label: "Weak", val: data.summary.weak, cls: "text-amber-500" },
              { label: "Profile Claims", val: data.summary.self_reported || 0, cls: "text-violet-400" },
              { label: "Unverified", val: data.summary.unverified, cls: "text-slate-400" },
            ].map((s) => (
              <div key={s.label} className="sb-card p-4">
                <div className="text-xs text-slate-500">{s.label}</div>
                <div className={`text-2xl font-extrabold font-mono ${s.cls}`}>{s.val}</div>
              </div>
            ))}
          </div>

          <SkillGraphCanvas nodes={data.nodes} edges={data.edges} />

          {/* Complementary Real-Data Recharts Visuals */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="sb-card p-5 space-y-3">
              <h2 className="font-bold text-sm flex items-center gap-2">
                <RadarIcon className="h-4 w-4 text-cyan-500" />
                Verified vs. Claimed vs. {data.target_role_title} Benchmark
              </h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={data.radar_data || []}>
                    <PolarGrid stroke="#334155" />
                    <PolarAngleAxis dataKey="skill" tick={{ fontSize: 10, fill: "#1B1446", fontWeight: 700 }} />
                    <PolarRadiusAxis domain={[0, 100]} tick={{ fontSize: 9, fill: "#1B1446" }} />
                    <Radar name="Role Target" dataKey="target" stroke="#4F6BFF" fill="#4F6BFF" fillOpacity={0.14} strokeWidth={2.5} />
                    <Radar name="Profile/Resume Claim" dataKey="claimed" stroke="#FF3D8B" fill="#FF3D8B" fillOpacity={0.22} strokeWidth={2.5} />
                    <Radar name="Verified Evidence" dataKey="verified" stroke="#00A396" fill="#00A396" fillOpacity={0.35} strokeWidth={2.5} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                    <Tooltip />
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="sb-card p-5 space-y-3">
              <h2 className="font-bold text-sm flex items-center gap-2">
                <Layers className="h-4 w-4 text-indigo-500" />
                Evidence Source Breakdown (Real Records)
              </h2>
              {(data.evidence_breakdown || []).length > 0 ? (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.evidence_breakdown} layout="vertical" margin={{ left: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                      <XAxis type="number" tick={{ fontSize: 10 }} />
                      <YAxis dataKey="source" type="category" width={120} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: "11px" }} />
                      <Bar dataKey="count" name="Records" fill="#6366f1" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-10 text-center">No evidence sources logged yet. Add skills in Profile or analyze a repo!</p>
              )}
            </div>
          </div>

          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-2"><Compass className="h-4 w-4 text-indigo-500" /> Recommended Next High-Leverage Skills</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {data.recommended_next.map((r: any) => (
                <div key={r.slug} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
                  <div className="font-bold">{r.name}</div>
                  <p className="text-slate-500">{r.reason}</p>
                  <div className="text-[11px] text-indigo-400">{(r.career_unlocks || []).join(", ")}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}

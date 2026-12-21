import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

const SIM_OPTIONS = ["docker", "aws", "ci-cd", "sql", "machine-learning", "deep-learning", "llm-ai", "fastapi", "react", "typescript", "testing", "security"];

export default function DigitalTwinPage() {
  const [selected, setSelected] = useState<string[]>(["docker", "aws", "ci-cd"]);
  const [level, setLevel] = useState(80);
  const [sim, setSim] = useState<any>(null);

  const { data: twin } = useQuery<any>({ queryKey: ["digital-twin"], queryFn: () => apiFetch("/api/student/digital-twin") });

  const toggle = (s: string) => setSelected((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));

  const runSim = async () => {
    const res = await apiFetch("/api/student/digital-twin/simulate", {
      method: "POST",
      body: JSON.stringify({ target_skills: selected, simulated_level: level }),
    });
    setSim(res);
  };

  return (
    <PortalShell title="AI Career Digital Twin & What-If Simulator" subtitle="Compare verified current readiness against hypothetical learning paths — simulated gains are clearly segregated from verified proof">
      <div className="space-y-6">
        {twin && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sb-card p-4">
              <div className="text-xs text-emerald-500 font-semibold">VERIFIED STATE</div>
              <div className="text-2xl font-extrabold font-mono mt-1">{twin.overall_job_readiness}%</div>
              <div className="text-[11px] text-slate-500">Primary Job Readiness</div>
            </div>
            <div className="sb-card p-4">
              <div className="text-xs text-slate-500">Verified Skills</div>
              <div className="text-2xl font-extrabold font-mono mt-1">{twin.verified_skills.length}</div>
            </div>
            <div className="sb-card p-4">
              <div className="text-xs text-slate-500">Avg Project Quality</div>
              <div className="text-2xl font-extrabold font-mono mt-1">{twin.avg_project_score}/100</div>
            </div>
            <div className="sb-card p-4">
              <div className="text-xs text-slate-500">Assessments / Vivas / Interviews</div>
              <div className="text-2xl font-extrabold font-mono mt-1">{twin.assessment_count} / {twin.viva_count} / {twin.interview_count}</div>
            </div>
          </div>
        )}

        <div className="sb-card p-6 space-y-4 border-violet-500/30">
          <div className="flex items-center gap-2 text-violet-500 dark:text-violet-300 font-bold">
            <Sparkles className="h-5 w-5" /> What-If Simulator — &ldquo;What happens if I learn…&rdquo;
          </div>
          <div className="flex flex-wrap gap-2">
            {SIM_OPTIONS.map((sk) => (
              <button
                key={sk}
                onClick={() => toggle(sk)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${selected.includes(sk) ? "border-violet-500 bg-violet-500/20 text-violet-600 dark:text-violet-200" : "border-slate-300 dark:border-slate-700 text-slate-500"}`}
              >
                {sk}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="text-xs font-medium flex items-center gap-2">
              Assumed proficiency: <b className="font-mono text-violet-400">{level}/100</b>
              <input type="range" min={50} max={95} value={level} onChange={(e) => setLevel(Number(e.target.value))} />
            </label>
            <button onClick={runSim} disabled={selected.length === 0} className="sb-btn-primary text-xs">
              Simulate Career Impact
            </button>
          </div>
        </div>

        {sim && (
          <div className="space-y-5">
            <div className="rounded-xl border border-violet-500/40 bg-violet-500/10 px-4 py-2.5 text-xs font-semibold text-violet-700 dark:text-violet-200">
              {sim.disclaimer}
            </div>
            <div className="sb-card p-5 space-y-3">
              <h2 className="font-bold text-sm">Verified vs. Simulated Role Readiness (%)</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={sim.role_deltas}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                    <XAxis dataKey="role_title" tick={{ fontSize: 10 }} interval={0} angle={-15} textAnchor="end" height={55} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="verified_readiness_pct" name="Verified Current %" fill="#10b981" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="simulated_readiness_pct" name="Simulated %" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            {sim.newly_unlocked_jobs?.length > 0 && (
              <div className="sb-card p-5 space-y-2">
                <h3 className="font-bold text-sm text-violet-400">Newly Unlocked Opportunities (≥65% simulated threshold)</h3>
                {sim.newly_unlocked_jobs.map((j: any) => (
                  <div key={j.job_id} className="rounded-xl bg-violet-500/10 border border-violet-500/20 px-4 py-2.5 flex justify-between text-xs">
                    <span className="font-semibold">{j.title}</span>
                    <span className="font-mono">{j.before_pct}% → <b className="text-violet-400">{j.after_pct}%</b></span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

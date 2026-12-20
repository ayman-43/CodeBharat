import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GitCompareArrows } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function CandidateComparePage() {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [result, setResult] = useState<any>(null);

  const { data: candidates = [] } = useQuery<any[]>({
    queryKey: ["compare-pool"],
    queryFn: () => apiFetch("/api/recruiter/candidates?blind_mode=true"),
  });

  const toggle = (id: string) => setSelectedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(0, 4)));

  const runCompare = async () => {
    const res = await apiFetch("/api/recruiter/candidates/compare", {
      method: "POST",
      body: JSON.stringify({ student_ids: selectedIds, blind_mode: true }),
    });
    setResult(res);
  };

  return (
    <PortalShell title="AI Candidate Comparison Engine" subtitle="Side-by-side explainable comparison grounded in verified skills, project evidence & vivas">
      <div className="space-y-5">
        <div className="sb-card p-5 space-y-3">
          <div className="text-xs font-semibold text-slate-500">Select 2–4 candidates (Blind Mode)</div>
          <div className="flex flex-wrap gap-2">
            {candidates.map((c) => (
              <button
                key={c.student_id}
                onClick={() => toggle(c.student_id)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${selectedIds.includes(c.student_id) ? "border-indigo-500 bg-indigo-500/15 text-indigo-400" : "border-slate-300 dark:border-slate-700 text-slate-500"}`}
              >
                {c.display_name} ({c.job_readiness_score}%)
              </button>
            ))}
          </div>
          <button onClick={runCompare} disabled={selectedIds.length < 2} className="sb-btn-primary text-xs">
            <GitCompareArrows className="h-4 w-4" /> Generate Comparison Report
          </button>
        </div>

        {result && (
          <div className="space-y-3">
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-500">{result.fairness_notice}</div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {result.candidates.map((c: any) => (
                <div key={c.student_id} className="sb-card p-5 space-y-3 text-xs">
                  <div className="font-bold text-base">{c.display_name}</div>
                  <div className="space-y-1">
                    <div>Job Readiness: <b className="font-mono text-emerald-500">{c.job_readiness_score}%</b></div>
                    <div>Avg Project Score: <b className="font-mono">{c.avg_project_score}/100</b> ({c.project_count} repo(s))</div>
                    <div>Viva Technical: <b className="font-mono">{c.viva_technical_score ?? "Unverified"}</b></div>
                  </div>
                  <div className="space-y-1 border-t border-slate-200 dark:border-slate-800 pt-2">
                    <div className="font-semibold">Top Verified Skills</div>
                    {c.verified_skills.slice(0, 5).map((s: any) => (
                      <div key={s.skill_slug} className="flex justify-between font-mono">
                        <span>{s.skill_slug}</span><span>{s.score}/100</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, ShieldCheck, Video } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function CandidateDiscoveryPage() {
  const [blindMode, setBlindMode] = useState(true);
  const [skillFilter, setSkillFilter] = useState("");
  const [jobId, setJobId] = useState("");
  const [msg, setMsg] = useState("");

  const { data: jobs = [] } = useQuery<any[]>({ queryKey: ["recruiter-jobs"], queryFn: () => apiFetch("/api/recruiter/jobs") });
  const { data: candidates = [] } = useQuery<any[]>({
    queryKey: ["recruiter-candidates", blindMode, skillFilter, jobId],
    queryFn: () => apiFetch(`/api/recruiter/candidates?blind_mode=${blindMode}&skill=${encodeURIComponent(skillFilter)}&job_id=${encodeURIComponent(jobId)}`),
  });

  const inviteInterview = async (studentId: string, label: string) => {
    await apiFetch("/api/interviews", {
      method: "POST",
      body: JSON.stringify({
        student_id: studentId,
        job_id: jobId || undefined,
        title: `Technical Coding Interview — ${label}`,
        duration_minutes: 45,
      }),
    });
    setMsg(`Interview invitation sent to ${label}! Open Live Interviews tab to enter the session.`);
  };

  return (
    <PortalShell title="Blind Skill-Based Talent Discovery" subtitle="First-stage screening hides college reputation, photo, email, and CGPA — ranking purely on verified proof">
      <div className="space-y-5">
        <div className="sb-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2.5 items-center">
            <input className="sb-input text-xs w-48" placeholder="Filter by skill (e.g. python)" value={skillFilter} onChange={(e) => setSkillFilter(e.target.value)} />
            <select className="sb-input text-xs w-56" value={jobId} onChange={(e) => setJobId(e.target.value)}>
              <option value="">General skill readiness ranking</option>
              {jobs.map((j) => <option key={j.id} value={j.id}>Match vs: {j.title}</option>)}
            </select>
          </div>
          <button
            onClick={() => setBlindMode((b) => !b)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition ${blindMode ? "border-emerald-500 bg-emerald-500/15 text-emerald-500" : "border-amber-500 bg-amber-500/15 text-amber-500"}`}
          >
            {blindMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            {blindMode ? "Blind Screening ON (Fair Mode)" : "Identity Revealed"}
          </button>
        </div>

        {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-500">{msg}</div>}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {candidates.map((c) => (
            <div key={c.student_id} className="sb-card p-5 space-y-3">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <h2 className="font-bold text-base flex items-center gap-2">
                    {c.display_name}
                    {c.blind_mode && <ShieldCheck className="h-4 w-4 text-emerald-500" />}
                  </h2>
                  <div className="text-xs text-slate-500 capitalize">
                    {c.primary_domain.replace(/-/g, " ")} · {c.experience_level}
                    {!c.blind_mode && c.college ? ` · ${c.college}` : ""}
                  </div>
                </div>
                <div className="text-right font-mono">
                  <div className="text-xl font-extrabold text-emerald-500">
                    {c.match ? `${c.match.total_score}%` : `${c.job_readiness_score}%`}
                  </div>
                  <div className="text-[10px] text-slate-500">{c.match ? "Explainable Match" : "Readiness"}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {c.verified_skills.map((s: any) => (
                  <span key={s.skill_slug} className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-mono text-cyan-500">
                    {s.skill_slug}: {s.score}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded-lg bg-slate-100 dark:bg-slate-800/70 p-2">
                  <div className="text-slate-500">Projects</div>
                  <div className="font-bold font-mono">{c.project_count} ({c.avg_project_score})</div>
                </div>
                <div className="rounded-lg bg-slate-100 dark:bg-slate-800/70 p-2">
                  <div className="text-slate-500">Viva Tech</div>
                  <div className="font-bold font-mono">{c.viva_technical_score ?? "—"}</div>
                </div>
                <div className="rounded-lg bg-slate-100 dark:bg-slate-800/70 p-2">
                  <div className="text-slate-500">Viva Clarity</div>
                  <div className="font-bold font-mono">{c.viva_clarity_score ?? "—"}</div>
                </div>
              </div>

              {c.blind_mode && (
                <div className="text-[10px] text-slate-500">
                  Hidden in Blind Mode: {(c.hidden_fields || []).join(", ")}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button onClick={() => inviteInterview(c.student_id, c.display_name)} className="sb-btn-primary text-xs py-1.5">
                  <Video className="h-3.5 w-3.5" /> Invite to Live Coding Interview
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}

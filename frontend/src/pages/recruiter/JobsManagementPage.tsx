import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, Upload } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function JobsManagementPage() {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [skillsStr, setSkillsStr] = useState("python:75,sql:70,machine-learning:75");
  const [salary, setSalary] = useState("9 - 15 LPA");
  const [atsResults, setAtsResults] = useState<any>(null);
  const [msg, setMsg] = useState("");

  const { data: jobs = [] } = useQuery<any[]>({ queryKey: ["recruiter-jobs"], queryFn: () => apiFetch("/api/recruiter/jobs") });

  const createJob = async () => {
    const req: Record<string, number> = {};
    skillsStr.split(",").forEach((pair) => {
      const [k, v] = pair.split(":").map((s) => s.trim());
      if (k) req[k] = Number(v) || 70;
    });
    await apiFetch("/api/recruiter/jobs", {
      method: "POST",
      body: JSON.stringify({ title, description: desc, required_skills: req, stipend_or_salary: salary, blind_screening_default: true }),
    });
    setTitle(""); setDesc(""); setMsg("Job published with default explainable matching weights (35% verified skills, 25% assessments, 15% projects, 10% resume, 10% comm, 5% edu).");
    qc.invalidateQueries({ queryKey: ["recruiter-jobs"] });
  };

  const parseBatch = async (jobId: string, files: FileList | null) => {
    if (!files?.length) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    const res = await apiFetch(`/api/recruiter/jobs/${jobId}/parse-resumes`, { method: "POST", body: fd });
    setAtsResults(res);
  };

  return (
    <PortalShell title="Jobs & Intelligent ATS Resume Parser" subtitle="Create jobs with explainable skill weights and screen multiple PDF/DOCX resumes without pedigree bias">
      <div className="space-y-6">
        <div className="sb-card p-5 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-2"><Briefcase className="h-4 w-4 text-indigo-500" /> Publish New Opportunity</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input className="sb-input text-xs" placeholder="Job Title (e.g. ML Engineer Intern)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input className="sb-input text-xs" placeholder="Salary / Stipend" value={salary} onChange={(e) => setSalary(e.target.value)} />
            <input className="sb-input text-xs font-mono" placeholder="skill:score, ..." value={skillsStr} onChange={(e) => setSkillsStr(e.target.value)} />
          </div>
          <textarea className="sb-input text-xs h-20" placeholder="Role description focused on real deliverables…" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <button onClick={createJob} disabled={!title.trim() || !desc.trim()} className="sb-btn-primary text-xs">Publish Role</button>
          {msg && <div className="text-xs text-emerald-500">{msg}</div>}
        </div>

        <div className="space-y-3">
          {jobs.map((j) => (
            <div key={j.id} className="sb-card p-5 flex flex-wrap justify-between items-start gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="font-bold text-base">{j.title} <span className="text-xs font-normal text-slate-500">· {j.stipend_or_salary} · {j.applicant_count} applicant(s)</span></div>
                <p className="text-xs text-slate-500">{j.description}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {Object.entries(j.required_skills || {}).map(([k, v]: any) => (
                    <span key={k} className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[10px] font-mono text-indigo-400">{k} ≥{v}</span>
                  ))}
                </div>
              </div>
              <label className="sb-btn-secondary text-xs cursor-pointer shrink-0">
                <Upload className="h-3.5 w-3.5" /> Batch Parse Resumes
                <input type="file" multiple accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => parseBatch(j.id, e.target.files)} />
              </label>
            </div>
          ))}
        </div>

        {atsResults && (
          <div className="sb-card p-5 space-y-3 border-cyan-500/30">
            <h3 className="font-bold text-sm">ATS Batch Screening Results — {atsResults.job_title} ({atsResults.screened_count} file(s))</h3>
            {atsResults.results.map((r: any, i: number) => (
              <div key={i} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3.5 flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold">{r.filename}</div>
                  <div className="text-emerald-500">Matched: {r.matched_skills.join(", ") || "none"}</div>
                  <div className="text-amber-500">Missing keywords: {r.missing_skills.join(", ") || "none"}</div>
                </div>
                <div className="font-mono font-bold text-right">
                  <div>Compat: {r.compatibility_pct}%</div>
                  <div className="text-slate-500">Quality: {r.quality_score}/100</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

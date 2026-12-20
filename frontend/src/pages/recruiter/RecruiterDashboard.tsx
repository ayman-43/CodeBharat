import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Bell, Briefcase, CheckSquare, EyeOff, Plus, Square, Trash2, Upload, Users, Video } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";
import { cn, statusColor } from "../../lib/utils";

/**
 * Streamlined Satark-style Recruiter Portal: Jobs & ATS + Applicant Selection -> Live Exam
 */
export default function RecruiterDashboard() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  // Release Job state
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [salary, setSalary] = useState("8 - 14 LPA");
  const [skillsStr, setSkillsStr] = useState("python:75,sql:70,machine-learning:75");
  const [showJobForm, setShowJobForm] = useState(false);

  // Applicant filtering & selection for exam
  const [jobFilter, setJobFilter] = useState("all");
  const [selectedApps, setSelectedApps] = useState<string[]>([]);
  const [atsResults, setAtsResults] = useState<any>(null);
  const [msg, setMsg] = useState("");

  const { data } = useQuery<any>({
    queryKey: ["recruiter-dashboard"],
    queryFn: () => apiFetch("/api/recruiter/dashboard"),
    refetchInterval: 8000,
  });
  const { data: jobs = [] } = useQuery<any[]>({
    queryKey: ["recruiter-jobs"],
    queryFn: () => apiFetch("/api/recruiter/jobs"),
  });

  const applicants: any[] = data?.recent_applicants || [];
  const visibleApps = jobFilter === "all" ? applicants : applicants.filter((a) => a.job_id === jobFilter);

  const toggleSelect = (studentId: string) => {
    setSelectedApps((p) => (p.includes(studentId) ? p.filter((x) => x !== studentId) : [...p, studentId]));
  };

  const selectAllVisible = () => {
    const ids = Array.from(new Set(visibleApps.map((a) => a.student_id)));
    setSelectedApps(ids);
  };

  const createJob = async () => {
    const req: Record<string, number> = {};
    skillsStr.split(",").forEach((pair) => {
      const [k, v] = pair.split(":").map((s) => s.trim());
      if (k) req[k] = Number(v) || 70;
    });
    await apiFetch("/api/recruiter/jobs", {
      method: "POST",
      body: JSON.stringify({
        title,
        description: desc,
        required_skills: req,
        stipend_or_salary: salary,
        blind_screening_default: true,
      }),
    });
    setTitle(""); setDesc(""); setShowJobForm(false);
    setMsg("Job role published! All students can now see and apply for it.");
    qc.invalidateQueries({ queryKey: ["recruiter-jobs"] });
    qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
  };

  const parseBatch = async (jobId: string, files: FileList | null) => {
    if (!files?.length) return;
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append("files", f));
    const res = await apiFetch(`/api/recruiter/jobs/${jobId}/parse-resumes`, { method: "POST", body: fd });
    setAtsResults(res);
  };

  const deleteJob = async (jobId: string, jobTitle: string) => {
    if (!window.confirm(`Delete job "${jobTitle}" and all its applications?`)) return;
    await apiFetch(`/api/recruiter/jobs/${jobId}`, { method: "DELETE" });
    setMsg(`Deleted job "${jobTitle}".`);
    qc.invalidateQueries({ queryKey: ["recruiter-jobs"] });
    qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
  };

  const deleteApplication = async (appId: string, label: string) => {
    if (!window.confirm(`Remove application from ${label}?`)) return;
    await apiFetch(`/api/recruiter/applications/${appId}`, { method: "DELETE" });
    setMsg(`Removed application from ${label}.`);
    qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
  };

  const sendToExamBuilder = () => {
    const qs = new URLSearchParams();
    if (selectedApps.length) qs.set("students", selectedApps.join(","));
    if (jobFilter !== "all") qs.set("job", jobFilter);
    navigate(`/recruiter/exams?${qs.toString()}`);
  };

  return (
    <PortalShell
      title="Jobs & ATS"
      subtitle="Release roles, screen resumes with Groq LLM ATS, view applied students & add selected candidates to a proctored Live Coding Exam"
    >
      <div className="space-y-6">
        {/* Focused KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Open Roles", val: data?.metrics?.open_jobs ?? 0, icon: Briefcase, bg: "bg-bsky-200" },
            { label: "Applied Students", val: data?.metrics?.total_applications ?? 0, icon: Users, bg: "bg-peacock-200" },
            { label: "Unread Alerts", val: data?.metrics?.unread_notifications ?? 0, icon: Bell, bg: "bg-rani-200" },
            { label: "Live Exams", val: data?.metrics?.live_exams ?? 0, icon: Video, bg: "bg-haldi-200" },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className={`sb-card p-4 space-y-1 ${k.bg}`}>
                <div className="flex justify-between text-xs font-bold text-ink/75">
                  <span>{k.label}</span>
                  <Icon className="h-4 w-4 text-ink" />
                </div>
                <div className="text-2xl font-display font-black font-mono text-ink">{k.val}</div>
              </div>
            );
          })}
        </div>

        {msg && (
          <div className="rounded-xl border-[2.5px] border-ink bg-peacock-100 px-4 py-2.5 text-xs font-bold text-ink">
            {msg}
          </div>
        )}

        {/* Release Job Role Section */}
        <div className="sb-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base flex items-center gap-2">
                <Briefcase className="h-4 w-4" /> Released Job Roles ({jobs.length})
              </h2>
              <p className="text-xs text-ink/70">Release a role — students apply with verified profiles &amp; resumes. Use Batch ATS to screen uploaded PDF/DOCX files.</p>
            </div>
            <button onClick={() => setShowJobForm((v) => !v)} className="sb-btn-primary text-xs whitespace-nowrap">
              <Plus className="h-4 w-4" /> {showJobForm ? "Close Form" : "Release New Job Role"}
            </button>
          </div>

          {showJobForm && (
            <div className="rounded-2xl border-[2.5px] border-ink bg-haldi-100 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input className="sb-input text-xs" placeholder="Job Role Title (e.g. Python Backend Intern)" value={title} onChange={(e) => setTitle(e.target.value)} />
                <input className="sb-input text-xs" placeholder="Salary / Stipend" value={salary} onChange={(e) => setSalary(e.target.value)} />
                <input className="sb-input text-xs font-mono" placeholder="skill:minScore, ..." value={skillsStr} onChange={(e) => setSkillsStr(e.target.value)} />
              </div>
              <textarea className="sb-input text-xs h-20" placeholder="Role description, deliverables & expectations…" value={desc} onChange={(e) => setDesc(e.target.value)} />
              <button onClick={createJob} disabled={!title.trim() || !desc.trim()} className="sb-btn-primary text-xs">
                Publish Job Role (Blind Screening ON)
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {jobs.map((j) => (
              <div key={j.id} className="rounded-2xl border-[2.5px] border-ink bg-paper p-4 space-y-2.5">
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{j.title}</div>
                    <div className="text-[11px] font-medium text-ink/65">{j.stipend_or_salary} · {j.location}</div>
                  </div>
                  <span className="rounded-full border-2 border-ink bg-peacock-200 px-2.5 py-0.5 text-[11px] font-mono font-bold whitespace-nowrap">
                    {j.applicant_count} applied
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {Object.entries(j.required_skills || {}).map(([k, v]: any) => (
                    <span key={k} className="rounded border border-ink/30 bg-stone px-1.5 py-0.5 text-[10px] font-mono font-bold">{k}≥{v}</span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button onClick={() => setJobFilter(j.id)} className="sb-btn-secondary py-1 text-[11px]">
                    View Applicants
                  </button>
                  <label className="sb-btn-secondary py-1 text-[11px] cursor-pointer whitespace-nowrap">
                    <Upload className="h-3.5 w-3.5" /> Screen Resumes (ATS)
                    <input type="file" multiple accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => parseBatch(j.id, e.target.files)} />
                  </label>
                  <button
                    type="button"
                    onClick={() => deleteJob(j.id, j.title)}
                    className="sb-btn-secondary py-1 px-2.5 text-[11px] hover:bg-rani-200"
                    title="Delete job & applications"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ATS Batch Parse Output */}
        {atsResults && (
          <div className="sb-card p-5 space-y-3 bg-bsky-100">
            <h3 className="font-display font-bold text-sm">ATS Resume Screening Results — {atsResults.job_title} ({atsResults.screened_count} file(s))</h3>
            {atsResults.results.map((r: any, i: number) => (
              <div key={i} className="rounded-xl border-2 border-ink bg-paper p-3 flex flex-wrap justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold">{r.filename} {r.rejected && <span className="ml-1 rounded bg-rani-200 px-1.5 py-0.5 text-[10px]">REJECTED: Not a Resume</span>}</div>
                  {!r.rejected ? (
                    <>
                      <div className="font-semibold" style={{ color: "#00A396" }}>Matched: {r.matched_skills.join(", ") || "none"}</div>
                      <div className="text-ink/70">Missing: {r.missing_skills.join(", ") || "none"}</div>
                    </>
                  ) : (
                    <div className="text-ink/70">{r.note}</div>
                  )}
                </div>
                {!r.rejected && (
                  <div className="font-mono font-black text-right">
                    <div>Match: {r.compatibility_pct}%</div>
                    <div className="text-ink/60">ATS Quality: {r.quality_score}/100</div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Applied Students -> Select -> Send to Live Coding Exam */}
        <div className="sb-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display font-bold text-base flex items-center gap-2">
                <EyeOff className="h-4 w-4" /> Applied Students ({visibleApps.length})
              </h2>
              <p className="text-xs text-ink/70">Check the students you want to invite, then click <b>Create Live Exam</b> to author your custom coding question(s).</p>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <select className="sb-input py-1.5 text-xs w-48" value={jobFilter} onChange={(e) => setJobFilter(e.target.value)}>
                <option value="all">All Released Roles</option>
                {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
              </select>
              <button onClick={selectAllVisible} className="sb-btn-secondary py-1.5 text-xs whitespace-nowrap">Select All</button>
              <button
                onClick={sendToExamBuilder}
                disabled={selectedApps.length === 0}
                className="sb-btn-primary py-1.5 text-xs whitespace-nowrap"
              >
                <Video className="h-3.5 w-3.5" /> Create Live Exam ({selectedApps.length})
              </button>
            </div>
          </div>

          {visibleApps.length === 0 ? (
            <p className="text-xs text-ink/60 py-4 text-center">No students have applied yet.</p>
          ) : (
            <div className="space-y-2">
              {visibleApps.map((a) => {
                const checked = selectedApps.includes(a.student_id);
                return (
                  <div
                    key={a.application_id}
                    onClick={() => toggleSelect(a.student_id)}
                    className={`cursor-pointer rounded-xl border-[2.5px] p-3.5 flex flex-wrap justify-between items-center gap-3 text-xs transition ${
                      checked ? "border-ink bg-haldi-100 shadow-sticker-sm" : "border-ink/25 bg-paper hover:border-ink"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      {checked ? <CheckSquare className="h-5 w-5 text-ink shrink-0" /> : <Square className="h-5 w-5 text-ink/40 shrink-0" />}
                      <div>
                        <div className="font-bold text-sm flex items-center gap-2">
                          {a.candidate_label}
                          {a.blind_active && <span className="rounded border border-ink bg-peacock-200 px-1.5 py-0.5 text-[10px]">BLIND</span>}
                          <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-bold", statusColor(a.stage))}>
                            {a.stage.replace("_", " ")}
                          </span>
                        </div>
                        <div className="text-ink/70">
                          Role: <b>{a.job_title}</b> · ATS Match: <b className="font-mono">{a.match_score}%</b>
                          {a.interview_status && ` · Exam: ${a.interview_status.toUpperCase()}`}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-ink/70">
                        {checked ? "Added to exam ✓" : "Click to add"}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteApplication(a.application_id, a.candidate_label);
                        }}
                        className="rounded-lg border-2 border-ink bg-paper p-1.5 hover:bg-rani-200 transition"
                        title="Delete application"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}

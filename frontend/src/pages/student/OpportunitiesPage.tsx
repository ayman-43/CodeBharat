import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, CheckCircle2, Eye, ExternalLink, FileText, Globe, Loader2, RefreshCw, ShieldCheck, Upload, XCircle } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { ResumeViewerModal } from "../../components/ResumeViewerModal";
import { apiFetch } from "../../lib/api";
import { cn, statusColor } from "../../lib/utils";

export default function OpportunitiesPage() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [errDetail, setErrDetail] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [viewingResume, setViewingResume] = useState<{ id: string; filename: string } | null>(null);

  const { data } = useQuery<any>({ queryKey: ["student-opps"], queryFn: () => apiFetch("/api/student/opportunities") });
  const { data: liveData } = useQuery<any>({ queryKey: ["tavily-live-jobs"], queryFn: () => apiFetch("/api/market/live-jobs") });

  const uploadResume = async (file?: File) => {
    if (!file) return;
    setMsg(""); setErrDetail(null);
    const fd = new FormData();
    fd.append("file", file);
    const token = localStorage.getItem("sb_access_token");
    const resp = await fetch("/api/student/resumes/upload", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const json = await resp.json();
    if (!resp.ok) {
      setErrDetail(json.detail || { message: "Uploaded file rejected as non-resume." });
      return;
    }
    setMsg(`Verified Resume accepted (${json.doc_verification?.provider_used}, ${Math.round((json.doc_verification?.confidence || 0) * 100)}% conf) & synced to ATS + RAG!`);
    qc.invalidateQueries({ queryKey: ["student-opps"] });
    qc.invalidateQueries({ queryKey: ["student-skill-graph"] });
  };

  const refreshTavily = async () => {
    setRefreshing(true);
    try {
      await apiFetch("/api/market/live-jobs/refresh", { method: "POST", body: JSON.stringify({}) });
      qc.invalidateQueries({ queryKey: ["tavily-live-jobs"] });
    } finally {
      setRefreshing(false);
    }
  };

  const apply = async (jobId: string) => {
    const res = await apiFetch("/api/student/apply", { method: "POST", body: JSON.stringify({ job_id: jobId }) });
    setMsg(`Application submitted! Match score: ${res.match_score}% (stage: ${res.stage})`);
    qc.invalidateQueries({ queryKey: ["student-opps"] });
  };

  const groups = [
    { key: "apply_now", label: "Apply Now — Meets Core Verified Requirements", cls: "text-emerald-500" },
    { key: "near_ready", label: "Near Ready — Manageable Skill Gap", cls: "text-cyan-500" },
    { key: "future", label: "Future Opportunity — Longer Roadmap", cls: "text-amber-500" },
  ];

  return (
    <PortalShell title="Opportunity Match Engine & Student ATS" subtitle="Matched on Profile Goal, Skills, LLM-Verified Resume & Real-Time Tavily Job Updates">
      <div className="space-y-6">
        <div className="sb-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-[240px] flex-1">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <FileText className="h-4 w-4" /> Resume Parser &amp; Groq LLM Verification Gate
              {(data?.resumes || []).length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-peacock-200 px-2.5 py-0.5 text-[10px] font-bold">
                  <CheckCircle2 className="h-3 w-3" /> Resume Uploaded
                </span>
              )}
            </h2>
            <p className="text-xs text-ink/70">
              {(data?.resumes || []).length > 0
                ? `Active resume: ${data.resumes[0].filename} (Quality ${data.resumes[0].quality_score}/100)`
                : "Uploaded files are verified to be genuine resumes matching your profile name before feeding ATS & RAG."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(data?.resumes || []).length > 0 && (
              <button
                type="button"
                onClick={() => setViewingResume({ id: data.resumes[0].id, filename: data.resumes[0].filename })}
                className="sb-btn-secondary text-xs whitespace-nowrap"
              >
                <Eye className="h-4 w-4 shrink-0" /> View Resume
              </button>
            )}
            <label className="sb-btn-primary text-xs cursor-pointer whitespace-nowrap shrink-0">
              <Upload className="h-4 w-4 shrink-0" /> <span>{(data?.resumes || []).length > 0 ? "Replace Resume" : "Upload Resume (PDF/DOCX/TXT)"}</span>
              <input type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => uploadResume(e.target.files?.[0])} />
            </label>
          </div>
        </div>

        {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-500 flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> {msg}</div>}
        {errDetail && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-500 space-y-1">
            <div className="font-bold flex items-center gap-1.5"><XCircle className="h-4 w-4" /> Rejected — Not a Valid Resume</div>
            <div>{typeof errDetail === "string" ? errDetail : errDetail.message}</div>
          </div>
        )}

        {/* Real-Time Tavily Web Jobs */}
        <div className="sb-card p-5 space-y-4 border-cyan-500/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-sm flex items-center gap-2 text-cyan-500">
                <Globe className="h-4 w-4" /> Real-Time Web Jobs (Tavily Live Search)
              </h2>
              <p className="text-[11px] text-slate-500">
                Personalized to your Profile goal, verified skills, declared skills & resume. {liveData?.query ? `Query: "${liveData.query}"` : ""}
              </p>
            </div>
            <button onClick={refreshTavily} disabled={refreshing} className="sb-btn-secondary text-xs py-1.5">
              {refreshing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh Live Jobs
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(liveData?.jobs || []).map((lj: any) => (
              <a
                key={lj.id}
                href={lj.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-slate-200 dark:border-slate-800 hover:border-cyan-500 p-4 space-y-2 transition block"
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="font-bold text-sm line-clamp-1">{lj.title}</div>
                  <span className="font-mono text-xs font-bold text-cyan-500 shrink-0">{lj.match_pct}%</span>
                </div>
                <p className="text-xs text-slate-500 line-clamp-2">{lj.snippet}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <span className="font-mono text-indigo-400">{lj.source_domain}</span>
                  <div className="flex items-center gap-1 flex-wrap">
                    {(lj.matched_skills || []).slice(0, 3).map((s: string) => (
                      <span key={s} className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-500">{s}</span>
                    ))}
                    <ExternalLink className="h-3 w-3 text-slate-400 ml-1" />
                  </div>
                </div>
              </a>
            ))}
          </div>
        </div>

        {/* Partner Portal Jobs */}
        {groups.map((g) => {
          const items = data?.opportunities?.[g.key] || [];
          return (
            <div key={g.key} className="space-y-3">
              <h2 className={`font-bold text-sm flex items-center gap-2 ${g.cls}`}>
                <Briefcase className="h-4 w-4" /> {g.label} ({items.length})
              </h2>
              {items.length === 0 ? (
                <p className="text-xs text-slate-500">No partner roles currently in this tier.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {items.map((o: any) => {
                    const app = data?.applications?.[o.job_id];
                    return (
                      <div key={o.job_id} className="sb-card p-5 space-y-3">
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <div className="font-bold">{o.title}</div>
                            <div className="text-xs text-slate-500">{o.company_name} · {o.location} · {o.stipend_or_salary}</div>
                          </div>
                          <span className="font-mono text-lg font-extrabold text-emerald-500">{o.match_score}%</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">{o.why_recommended}</p>
                        <div className="flex justify-between items-center pt-1">
                          <span className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", statusColor(app ? app.stage : o.opportunity_type))}>
                            {app ? `Applied · ${app.stage}` : o.opportunity_type}
                          </span>
                          {!app && (
                            <button onClick={() => apply(o.job_id)} className="sb-btn-primary text-xs py-1.5">Apply with Verified Passport</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {viewingResume && (
        <ResumeViewerModal resumeId={viewingResume.id} filename={viewingResume.filename} onClose={() => setViewingResume(null)} />
      )}
    </PortalShell>
  );
}

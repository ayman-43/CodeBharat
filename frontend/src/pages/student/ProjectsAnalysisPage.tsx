import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, FileArchive, FolderGit2, Linkedin, Loader2, Mic, Sparkles, Upload } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function ProjectsAnalysisPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"github" | "linkedin" | "kaggle">("github");
  const [repoUrl, setRepoUrl] = useState("demo://skillbridge-demo/customer-churn-ml-pipeline");
  const [liUrl, setLiUrl] = useState("https://linkedin.com/in/demo-learner");
  const [liText, setLiText] = useState("");
  const [kgUrl, setKgUrl] = useState("https://kaggle.com/demo-learner");
  const [kgSummary, setKgSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedReport, setSelectedReport] = useState<any>(null);

  const { data: reports = [] } = useQuery<any[]>({
    queryKey: ["student-projects"],
    queryFn: () => apiFetch("/api/analysis/projects"),
  });

  const active = selectedReport || reports[0];

  const runGitHub = async () => {
    setBusy(true); setError("");
    try {
      const res = await apiFetch("/api/analysis/github", { method: "POST", body: JSON.stringify({ repo_url: repoUrl }) });
      setSelectedReport(res);
      qc.invalidateQueries({ queryKey: ["student-projects"] });
      qc.invalidateQueries({ queryKey: ["student-dashboard"] });
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  const uploadZip = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiFetch("/api/analysis/github/upload-zip", { method: "POST", body: fd });
      setSelectedReport(res);
      qc.invalidateQueries({ queryKey: ["student-projects"] });
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  const runLinkedIn = async () => {
    setBusy(true); setError("");
    try {
      const res = await apiFetch("/api/analysis/linkedin", { method: "POST", body: JSON.stringify({ profile_url: liUrl, public_content: liText }) });
      setSelectedReport(res);
      qc.invalidateQueries({ queryKey: ["student-projects"] });
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  const uploadNotebook = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("profile_url", kgUrl);
      fd.append("summary", kgSummary);
      const res = await apiFetch("/api/analysis/kaggle/upload-notebook", { method: "POST", body: fd });
      setSelectedReport(res);
      qc.invalidateQueries({ queryKey: ["student-projects"] });
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  const runKaggleText = async () => {
    setBusy(true); setError("");
    try {
      const res = await apiFetch("/api/analysis/kaggle", { method: "POST", body: JSON.stringify({ profile_url: kgUrl, summary: kgSummary }) });
      setSelectedReport(res);
      qc.invalidateQueries({ queryKey: ["student-projects"] });
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <PortalShell title="AI Multi-Agent Project Analysis" subtitle="LangGraph 10-agent source inspection for GitHub, ZIP archives, Kaggle notebooks & public LinkedIn content">
      <div className="space-y-6">
        <div className="sb-card p-5 space-y-4">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "github", label: "GitHub / Repo ZIP", icon: FolderGit2 },
              { id: "kaggle", label: "Kaggle / .ipynb Notebook", icon: Sparkles },
              { id: "linkedin", label: "LinkedIn Public Content", icon: Linkedin },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id as any)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold border transition ${tab === t.id ? "border-indigo-500 bg-indigo-500/15 text-indigo-600 dark:text-cyan-300" : "border-slate-200 dark:border-slate-700 text-slate-500"}`}
                >
                  <Icon className="h-4 w-4" /> {t.label}
                </button>
              );
            })}
          </div>

          {tab === "github" && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input className="sb-input flex-1 font-mono text-xs" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="https://github.com/owner/repo or demo://skillbridge-demo/customer-churn-ml-pipeline" />
                <button onClick={runGitHub} disabled={busy} className="sb-btn-primary shrink-0">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Run 10-Agent Analysis
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <div className="flex flex-wrap gap-2">
                  <span>Try bundled source fixtures:</span>
                  <button onClick={() => setRepoUrl("demo://skillbridge-demo/customer-churn-ml-pipeline")} className="underline text-indigo-400">churn-ml-pipeline</button>
                  <button onClick={() => setRepoUrl("demo://skillbridge-demo/taskflow-fastapi-react")} className="underline text-indigo-400">taskflow-fastapi-react</button>
                </div>
                <label className="sb-btn-secondary py-1.5 text-xs cursor-pointer">
                  <FileArchive className="h-3.5 w-3.5" /> Upload Repo .ZIP
                  <input type="file" accept=".zip" className="hidden" onChange={(e) => uploadZip(e.target.files?.[0])} />
                </label>
              </div>
            </div>
          )}

          {tab === "kaggle" && (
            <div className="space-y-3">
              <input className="sb-input text-xs" value={kgUrl} onChange={(e) => setKgUrl(e.target.value)} placeholder="Kaggle profile or notebook URL" />
              <textarea className="sb-input text-xs h-24" value={kgSummary} onChange={(e) => setKgSummary(e.target.value)} placeholder="Optional methodology notes (EDA, features, CV, metrics). Upload a real .ipynb file below for cell-level AST inspection!" />
              <div className="flex flex-wrap gap-2.5">
                <label className="sb-btn-primary text-xs cursor-pointer">
                  <Upload className="h-4 w-4" /> Upload .ipynb Notebook
                  <input type="file" accept=".ipynb,.json" className="hidden" onChange={(e) => uploadNotebook(e.target.files?.[0])} />
                </label>
                <button onClick={runKaggleText} disabled={busy} className="sb-btn-secondary text-xs">Analyze Summary Only</button>
              </div>
            </div>
          )}

          {tab === "linkedin" && (
            <div className="space-y-3">
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                Privacy notice: SkillBridge never scrapes private LinkedIn data. Paste public posts, articles, project announcements, or certifications you choose to share.
              </div>
              <input className="sb-input text-xs" value={liUrl} onChange={(e) => setLiUrl(e.target.value)} placeholder="https://linkedin.com/in/your-profile" />
              <textarea className="sb-input text-xs h-24" value={liText} onChange={(e) => setLiText(e.target.value)} placeholder="Paste public technical posts, hackathon achievements, project announcements, certifications..." />
              <button onClick={runLinkedIn} disabled={busy || !liText.trim()} className="sb-btn-primary text-xs">Analyze Public Content</button>
            </div>
          )}

          {error && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-400">{error}</div>}
        </div>

        {/* Reports list + Detail view */}
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-5">
          <div className="sb-card p-4 space-y-2 h-fit">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">Analysis History ({reports.length})</div>
            {reports.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedReport(r)}
                className={`w-full text-left rounded-xl p-3 border transition ${active?.id === r.id ? "border-indigo-500 bg-indigo-500/10" : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40"}`}
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="text-xs font-bold truncate">{r.title}</span>
                  <span className="font-mono text-xs font-bold text-emerald-500">{r.overall_score}</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 uppercase">{r.analysis_type} · {r.source_type}</div>
              </button>
            ))}
          </div>

          {active ? (
            <div className="xl:col-span-3 space-y-5">
              <div className="sb-card p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                      <span>SOURCE: {active.source_type}</span>·<span>ENGINE: {active.provider_used}</span>
                    </div>
                    <h2 className="text-xl font-bold mt-1">{active.title}</h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500">Overall Score</div>
                      <div className="text-3xl font-extrabold font-mono text-emerald-500">{active.overall_score}/100</div>
                    </div>
                    {active.analysis_type === "github" && (
                      <Link to={`/student/viva?report=${active.id}`} className="sb-btn-primary text-xs">
                        <Mic className="h-4 w-4" /> Start Project Viva
                      </Link>
                    )}
                  </div>
                </div>

                {/* Breakdown Scores */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {Object.entries(active.scores_breakdown || {}).map(([k, v]: any) => (
                    <div key={k} className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-500 truncate">{k.replace(/_/g, " ")}</div>
                      <div className="text-lg font-bold font-mono mt-0.5">{typeof v === "boolean" ? (v ? "YES" : "NO") : v}</div>
                    </div>
                  ))}
                </div>

                {active.tech_stack?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {active.tech_stack.map((t: string) => (
                      <span key={t} className="rounded-full bg-indigo-500/12 border border-indigo-500/25 px-2.5 py-0.5 text-xs font-medium text-indigo-600 dark:text-cyan-300">{t}</span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-1.5">
                    <div className="font-bold text-emerald-500">Strengths</div>
                    {(active.strengths || []).map((s: string, i: number) => <p key={i}>• {s}</p>)}
                  </div>
                  <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 space-y-1.5">
                    <div className="font-bold text-amber-500">Weaknesses / Gaps</div>
                    {(active.weaknesses || []).map((s: string, i: number) => <p key={i}>• {s}</p>)}
                  </div>
                  <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5 space-y-1.5">
                    <div className="font-bold text-cyan-500">Recommended Improvements</div>
                    {(active.improvements || []).map((s: string, i: number) => <p key={i}>• {s}</p>)}
                  </div>
                </div>

                {/* Unverified disclosures */}
                {active.unverified_items?.length > 0 && (
                  <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-1 text-xs">
                    <div className="flex items-center gap-1.5 font-bold text-amber-500">
                      <AlertTriangle className="h-3.5 w-3.5" /> Explicit Verification Boundaries
                    </div>
                    {active.unverified_items.map((u: string, i: number) => <p key={i} className="text-slate-600 dark:text-slate-400">• {u}</p>)}
                  </div>
                )}
              </div>

              {/* 10-Agent LangGraph Execution Trace */}
              <div className="sb-card p-5 space-y-3">
                <h3 className="font-bold text-sm">LangGraph Multi-Agent Execution Trace</h3>
                <div className="space-y-2">
                  {(active.agent_trace || []).map((step: any, i: number) => (
                    <div key={i} className="flex items-start justify-between gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 text-xs">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">{step.agent}</div>
                          <div className="text-slate-500 dark:text-slate-400 mt-0.5">{step.summary}</div>
                        </div>
                      </div>
                      {step.score !== undefined && <span className="font-mono font-bold text-cyan-500 shrink-0">{step.score}</span>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="xl:col-span-3 sb-card p-10 text-center text-sm text-slate-500">
              Submit a GitHub repository, ZIP archive, Kaggle notebook, or public LinkedIn text above to launch the 10-agent LangGraph pipeline.
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Eye, FileText, Plus, Save, ShieldCheck, Sparkles, Trash2, Upload, X, XCircle } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { ResumeViewerModal } from "../../components/ResumeViewerModal";
import { apiFetch } from "../../lib/api";

interface DeclaredSkill {
  skill_slug: string;
  name: string;
  level: string;
}

export default function StudentProfilePage() {
  const qc = useQueryClient();
  const { data } = useQuery<any>({ queryKey: ["student-profile"], queryFn: () => apiFetch("/api/student/profile") });
  const { data: catalog = [] } = useQuery<any[]>({ queryKey: ["skills-catalog"], queryFn: () => apiFetch("/api/student/skills-catalog") });
  const { data: domains = [] } = useQuery<any[]>({ queryKey: ["domains"], queryFn: () => apiFetch("/api/student/domains") });

  const [careerGoal, setCareerGoal] = useState("");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [primaryDomain, setPrimaryDomain] = useState("data-science");
  const [location, setLocation] = useState("India");
  const [college, setCollege] = useState("");
  const [department, setDepartment] = useState("");
  const [expLevel, setExpLevel] = useState("intermediate");
  const [githubUrl, setGithubUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [kaggleUrl, setKaggleUrl] = useState("");
  const [declaredSkills, setDeclaredSkills] = useState<DeclaredSkill[]>([]);

  const [newSkillSlug, setNewSkillSlug] = useState("docker");
  const [newSkillCustom, setNewSkillCustom] = useState("");
  const [newSkillLevel, setNewSkillLevel] = useState("intermediate");

  const [saveMsg, setSaveMsg] = useState("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadResult, setUploadResult] = useState<any>(null);
  const [uploadError, setUploadError] = useState<any>(null);
  const [viewingResume, setViewingResume] = useState<{ id: string; filename: string } | null>(null);

  const handleDeleteResume = async (id: string) => {
    if (!window.confirm("Remove this uploaded resume from your profile, ATS & RAG?")) return;
    await apiFetch(`/api/student/resumes/${id}`, { method: "DELETE" });
    qc.invalidateQueries({ queryKey: ["student-profile"] });
    qc.invalidateQueries({ queryKey: ["student-opps"] });
    qc.invalidateQueries({ queryKey: ["student-skill-graph"] });
  };

  useEffect(() => {
    if (!data?.profile) return;
    const p = data.profile;
    setCareerGoal(p.career_goal || p.learning_goals || "");
    setHeadline(p.headline || "");
    setBio(p.bio || "");
    setPrimaryDomain(p.primary_domain || "data-science");
    setLocation(p.location || "India");
    setCollege(p.college || "");
    setDepartment(p.department || "");
    setExpLevel(p.experience_level || "intermediate");
    setGithubUrl(p.github_url || "");
    setLinkedinUrl(p.linkedin_url || "");
    setKaggleUrl(p.kaggle_url || "");
    setDeclaredSkills(p.declared_skills || []);
  }, [data]);

  const addSkill = () => {
    const custom = newSkillCustom.trim();
    const match = catalog.find((c) => c.slug === newSkillSlug);
    const slug = custom ? custom.toLowerCase().replace(/\s+/g, "-") : newSkillSlug;
    const name = custom || match?.name || slug;
    if (!slug || declaredSkills.some((s) => s.skill_slug === slug)) return;
    setDeclaredSkills([...declaredSkills, { skill_slug: slug, name, level: newSkillLevel }]);
    setNewSkillCustom("");
  };

  const removeSkill = (slug: string) => setDeclaredSkills(declaredSkills.filter((s) => s.skill_slug !== slug));

  const saveProfile = async () => {
    setSaveMsg("");
    await apiFetch("/api/student/profile", {
      method: "PUT",
      body: JSON.stringify({
        career_goal: careerGoal,
        learning_goals: careerGoal,
        headline,
        bio,
        primary_domain: primaryDomain,
        location,
        college,
        department,
        experience_level: expLevel,
        github_url: githubUrl,
        linkedin_url: linkedinUrl,
        kaggle_url: kaggleUrl,
        declared_skills: declaredSkills,
      }),
    });
    setSaveMsg("Profile saved! Synced to ATS matching, RAG Career Assistant, Skill Graph & Tavily Live Jobs.");
    qc.invalidateQueries({ queryKey: ["student-profile"] });
    qc.invalidateQueries({ queryKey: ["student-skill-graph"] });
    qc.invalidateQueries({ queryKey: ["student-dashboard"] });
  };

  const handleResumeUpload = async (file?: File) => {
    if (!file) return;
    setUploadBusy(true);
    setUploadResult(null);
    setUploadError(null);
    try {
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
        setUploadError(json.detail || { message: "Upload rejected." });
      } else {
        setUploadResult(json);
        qc.invalidateQueries({ queryKey: ["student-profile"] });
        qc.invalidateQueries({ queryKey: ["student-opps"] });
        qc.invalidateQueries({ queryKey: ["student-skill-graph"] });
      }
    } catch (e: any) {
      setUploadError({ message: e.message });
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <PortalShell
      title="My Profile, Career Goal & Verified Resume"
      subtitle="Your goal, skills & LLM-verified resume directly power ATS matching, RAG answers, Skill Graph & real-time Tavily job search"
    >
      <div className="space-y-6">
        {saveMsg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-500 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" /> {saveMsg}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Career Goal & Core Info */}
          <div className="lg:col-span-2 sb-card p-6 space-y-4">
            <h2 className="font-bold text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-500" /> Career Goal & Personal Details
            </h2>
            <div>
              <label className="text-xs font-semibold text-slate-500">Career Goal (used by ATS, RAG & Tavily Live Jobs)</label>
              <input
                className="sb-input mt-1"
                value={careerGoal}
                onChange={(e) => setCareerGoal(e.target.value)}
                placeholder="e.g. Data Scientist building production ML, SQL analytics & GenAI pipelines"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-500">Primary Domain</label>
                <select className="sb-input mt-1" value={primaryDomain} onChange={(e) => setPrimaryDomain(e.target.value)}>
                  {domains.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Experience Level</label>
                <select className="sb-input mt-1" value={expLevel} onChange={(e) => setExpLevel(e.target.value)}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Headline</label>
                <input className="sb-input mt-1 text-xs" value={headline} onChange={(e) => setHeadline(e.target.value)} />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Location (for live job search)</label>
                <input className="sb-input mt-1 text-xs" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bengaluru, India" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">College (hidden in Blind Mode)</label>
                <input className="sb-input mt-1 text-xs" value={college} onChange={(e) => setCollege(e.target.value)} />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-500">Department</label>
                <input className="sb-input mt-1 text-xs" value={department} onChange={(e) => setDepartment(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">Short Bio</label>
              <textarea className="sb-input mt-1 h-20 text-xs" value={bio} onChange={(e) => setBio(e.target.value)} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input className="sb-input text-xs font-mono" placeholder="GitHub URL" value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} />
              <input className="sb-input text-xs font-mono" placeholder="LinkedIn URL" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} />
              <input className="sb-input text-xs font-mono" placeholder="Kaggle URL" value={kaggleUrl} onChange={(e) => setKaggleUrl(e.target.value)} />
            </div>

            {/* Declared Skills */}
            <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
              <div>
                <h3 className="font-bold text-sm">My Skills (Self-Reported Claims → ATS, RAG & Skill Graph)</h3>
                <p className="text-[11px] text-slate-500">Added skills show on your Skill Graph as dashed violet nodes until verified via projects, assessments, or vivas.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <select className="sb-input text-xs w-48" value={newSkillSlug} onChange={(e) => setNewSkillSlug(e.target.value)}>
                  {catalog.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                </select>
                <input className="sb-input text-xs w-40" placeholder="Or custom skill…" value={newSkillCustom} onChange={(e) => setNewSkillCustom(e.target.value)} />
                <select className="sb-input text-xs w-36" value={newSkillLevel} onChange={(e) => setNewSkillLevel(e.target.value)}>
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
                <button type="button" onClick={addSkill} className="sb-btn-secondary text-xs">
                  <Plus className="h-4 w-4" /> Add Skill
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {declaredSkills.map((sk) => (
                  <span key={sk.skill_slug} className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/40 bg-violet-500/10 px-3 py-1 text-xs text-violet-600 dark:text-violet-300">
                    <b>{sk.name}</b> · {sk.level}
                    <button onClick={() => removeSkill(sk.skill_slug)} className="hover:text-rose-400"><X className="h-3.5 w-3.5" /></button>
                  </span>
                ))}
                {declaredSkills.length === 0 && <span className="text-xs text-slate-500">No self-reported skills added yet.</span>}
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button onClick={saveProfile} className="sb-btn-primary">
                <Save className="h-4 w-4" /> Save Profile & Sync ATS / RAG
              </button>
            </div>
          </div>

          {/* Resume Upload with Groq LLM Verification */}
          <div className="space-y-4">
            <div className="sb-card p-6 space-y-4 border-indigo-500/30">
              <div className="flex items-center gap-2 font-bold text-base">
                <FileText className="h-5 w-5 text-cyan-500" /> Resume Upload & Groq LLM Gate
              </div>
              <p className="text-xs text-ink/70 leading-relaxed">
                Every uploaded PDF, DOCX, or TXT file is inspected by our live <b>Groq LLM classifier</b> to verify both: (1) it is genuinely a resume/CV, and (2) the <b>candidate name matches your Profile name ({data?.user?.full_name || "you"})</b> before syncing to ATS &amp; RAG.
              </p>
              <label className="sb-btn-primary w-full cursor-pointer text-xs py-3">
                <Upload className="h-4 w-4" />{" "}
                {uploadBusy
                  ? "Verifying with Groq LLM…"
                  : (data?.resumes || []).length > 0
                    ? "Replace / Upload New Resume"
                    : "Upload Resume (PDF / DOCX / TXT)"}
                <input type="file" accept=".pdf,.docx,.txt" className="hidden" disabled={uploadBusy} onChange={(e) => handleResumeUpload(e.target.files?.[0])} />
              </label>

              {(data?.resumes || []).length > 0 && !uploadResult && (
                <div className="rounded-xl border-[2.5px] border-ink bg-peacock-100 p-3.5 text-xs space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" /> Resume Uploaded &amp; Active ✓
                  </div>
                  <div className="truncate font-semibold">{data.resumes[0].filename}</div>
                  <button
                    type="button"
                    onClick={() => setViewingResume({ id: data.resumes[0].id, filename: data.resumes[0].filename })}
                    className="sb-btn-secondary w-full py-1.5 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" /> View Uploaded Resume
                  </button>
                </div>
              )}

              {uploadError && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs space-y-1.5 text-rose-600 dark:text-rose-300">
                  <div className="font-bold flex items-center gap-1.5"><XCircle className="h-4 w-4" /> Document Rejected — Not a Resume</div>
                  <p>{typeof uploadError === "string" ? uploadError : uploadError.message}</p>
                  {uploadError.verification && (
                    <div className="font-mono text-[10px] opacity-90">
                      Model: {uploadError.verification.provider_used} · Detected: {uploadError.verification.doc_type_detected} · Confidence: {Math.round((uploadError.verification.confidence || 0) * 100)}%
                    </div>
                  )}
                </div>
              )}

              {uploadResult && (
                <div className="rounded-xl border-[2.5px] border-ink bg-peacock-100 p-3.5 text-xs space-y-1.5 text-ink">
                  <div className="font-bold flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" /> Verified Resume &amp; Name Matched!</div>
                  <p><b>{uploadResult.filename}</b> — Quality: {uploadResult.quality_score}/100</p>
                  {uploadResult.doc_verification?.candidate_name && (
                    <div className="font-bold">
                      Identity Match: <span className="underline">{uploadResult.doc_verification.candidate_name}</span> ✓
                    </div>
                  )}
                  <div className="font-mono text-[10px]">
                    Model: {uploadResult.doc_verification?.provider_used} · Confidence: {Math.round((uploadResult.doc_verification?.confidence || 0) * 100)}%
                  </div>
                  <div className="text-[11px]">{uploadResult.doc_verification?.reason}</div>
                </div>
              )}
            </div>

            <div className="sb-card p-5 space-y-3">
              <h3 className="font-bold text-sm">Verified Resumes ({(data?.resumes || []).length})</h3>
              {(data?.resumes || []).length === 0 ? (
                <p className="text-xs text-slate-500">No resumes uploaded yet.</p>
              ) : (
                (data?.resumes || []).map((r: any) => (
                  <div key={r.id} className="rounded-xl border-2 border-ink bg-paper p-3 text-xs space-y-2">
                    <div className="flex justify-between items-center gap-2">
                      <span className="font-bold truncate">{r.filename}</span>
                      <span className="font-mono font-black shrink-0" style={{ color: "#00A396" }}>{r.quality_score}/100</span>
                    </div>
                    <div className="text-[10px] font-bold font-mono" style={{ color: "#00A396" }}>
                      ✓ Resume Uploaded &amp; LLM Verified{r.doc_verification?.candidate_name ? ` (${r.doc_verification.candidate_name})` : ""}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(r.parsed_data?.skills || []).slice(0, 8).map((s: string) => (
                        <span key={s} className="rounded border border-ink/25 bg-bsky-100 px-1.5 py-0.5 text-[10px] font-bold">{s}</span>
                      ))}
                    </div>
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={() => setViewingResume({ id: r.id, filename: r.filename })} className="sb-btn-secondary py-1 text-[11px] flex-1">
                        <Eye className="h-3.5 w-3.5" /> View Resume
                      </button>
                      <button type="button" onClick={() => handleDeleteResume(r.id)} className="sb-btn-secondary py-1 px-2.5 text-[11px]" title="Delete resume">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="sb-card p-5 space-y-2">
              <h3 className="font-bold text-sm">Verified Evidence Skills ({(data?.verified_skills || []).length})</h3>
              <div className="flex flex-wrap gap-1.5">
                {(data?.verified_skills || []).map((s: any) => (
                  <span key={s.skill_slug} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-mono text-emerald-500">
                    {s.skill_slug}: {s.score}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      {viewingResume && (
        <ResumeViewerModal resumeId={viewingResume.id} filename={viewingResume.filename} onClose={() => setViewingResume(null)} />
      )}
    </PortalShell>
  );
}

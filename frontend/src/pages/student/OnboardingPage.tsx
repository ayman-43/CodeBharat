import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Sparkles } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../context/AuthContext";
import { BrandLogo } from "../../components/layout/BrandLogo";

const ROLE_OPTIONS = ["Data Scientist", "AI Engineer", "Full-Stack Developer", "Backend Developer", "Frontend Developer", "Cloud Engineer", "DevOps Engineer", "Cybersecurity Analyst"];
const LANG_OPTIONS = ["Python", "SQL", "JavaScript", "TypeScript", "Java", "C++", "C", "Go"];

export default function OnboardingPage() {
  const [domains, setDomains] = useState<any[]>([]);
  const [primary, setPrimary] = useState("data-science");
  const [secondary, setSecondary] = useState<string[]>(["machine-learning"]);
  const [expLevel, setExpLevel] = useState("intermediate");
  const [langs, setLangs] = useState<string[]>(["Python", "SQL"]);
  const [roles, setRoles] = useState<string[]>(["Data Scientist"]);
  const [goals, setGoals] = useState("Build verifiable projects and become job-ready in 4 weeks.");
  const [college, setCollege] = useState("");
  const [dept, setDept] = useState("Computer Science");
  const [busy, setBusy] = useState(false);
  const { refreshUser } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    apiFetch("/api/student/domains").then(setDomains).catch(() => {});
  }, []);

  const toggleArr = (arr: string[], setArr: (v: string[]) => void, val: string) => {
    setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/student/onboarding", {
        method: "POST",
        body: JSON.stringify({
          primary_domain: primary,
          secondary_domains: secondary.filter((s) => s !== primary),
          experience_level: expLevel,
          preferred_languages: langs,
          target_job_roles: roles,
          learning_goals: goals,
          college,
          department: dept,
        }),
      });
      await refreshUser();
      navigate("/student");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen graph-paper text-ink p-5 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo />
          <span className="text-xs font-semibold rounded-full bg-indigo-500/15 text-indigo-500 dark:text-cyan-300 px-3 py-1">
            Personalization Step
          </span>
        </div>

        <div className="sb-card p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Sparkles className="h-6 w-6 text-indigo-500" /> Choose Your Technical Focus
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Your dashboard, assessments, challenges, roadmap, and opportunity matches adapt automatically. You can change this anytime.
            </p>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Primary Domain (15 domains available)</label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {domains.map((d) => {
                const active = primary === d.slug;
                return (
                  <button
                    key={d.slug}
                    type="button"
                    onClick={() => setPrimary(d.slug)}
                    className={`rounded-xl border p-3 text-left transition ${active ? "border-indigo-500 bg-indigo-500/10" : "border-slate-200 dark:border-slate-800 hover:border-slate-400"}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{d.name}</span>
                      {active && <Check className="h-4 w-4 text-indigo-500" />}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{d.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Secondary Domains (optional)</label>
            <div className="flex flex-wrap gap-2">
              {domains.filter((d) => d.slug !== primary).map((d) => (
                <button
                  key={d.slug}
                  type="button"
                  onClick={() => toggleArr(secondary, setSecondary, d.slug)}
                  className={`rounded-full px-3 py-1 text-xs font-medium border transition ${secondary.includes(d.slug) ? "border-cyan-500 bg-cyan-500/15 text-cyan-400" : "border-slate-300 dark:border-slate-700 text-slate-500"}`}
                >
                  {d.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Experience Level</label>
              <select className="sb-input mt-1.5" value={expLevel} onChange={(e) => setExpLevel(e.target.value)}>
                <option value="beginner">Beginner — Building fundamentals</option>
                <option value="intermediate">Intermediate — Shipping projects</option>
                <option value="advanced">Advanced — Production systems</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Department (Cohort analytics only)</label>
              <input className="sb-input mt-1.5" value={dept} onChange={(e) => setDept(e.target.value)} placeholder="e.g. Data Science" />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Preferred Programming Languages</label>
            <div className="flex flex-wrap gap-2">
              {LANG_OPTIONS.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => toggleArr(langs, setLangs, l)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border ${langs.includes(l) ? "border-indigo-500 bg-indigo-500/15 text-indigo-400" : "border-slate-300 dark:border-slate-700 text-slate-500"}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Target Job Roles</label>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => toggleArr(roles, setRoles, r)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium border ${roles.includes(r) ? "border-emerald-500 bg-emerald-500/15 text-emerald-400" : "border-slate-300 dark:border-slate-700 text-slate-500"}`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500">Learning Goals</label>
            <textarea className="sb-input mt-1.5 h-20" value={goals} onChange={(e) => setGoals(e.target.value)} />
          </div>

          <div className="flex justify-end">
            <button onClick={handleSave} disabled={busy} className="sb-btn-primary px-6 py-3">
              {busy ? "Saving…" : "Save & Enter Student Portal"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

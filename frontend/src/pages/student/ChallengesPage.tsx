import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Code2, Send } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function ChallengesPage() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState<string | null>(null);
  const [repoUrl, setRepoUrl] = useState("demo://skillbridge-demo/customer-churn-ml-pipeline");
  const [summary, setSummary] = useState("");
  const [msg, setMsg] = useState("");

  const { data: challenges = [] } = useQuery<any[]>({ queryKey: ["challenges"], queryFn: () => apiFetch("/api/challenges") });
  const { data: mySubs = [] } = useQuery<any[]>({ queryKey: ["my-challenge-subs"], queryFn: () => apiFetch("/api/challenges/my/submissions") });

  const submit = async (id: string) => {
    const res = await apiFetch(`/api/challenges/${id}/submit`, {
      method: "POST",
      body: JSON.stringify({ repo_url: repoUrl, summary }),
    });
    setMsg(`Submitted! Automated static repo evaluation: ${res.auto_score}/100`);
    setSelected(null);
    setSummary("");
    qc.invalidateQueries({ queryKey: ["my-challenge-subs"] });
  };

  return (
    <PortalShell title="Proof-of-Work Challenge Arena" subtitle="Solve real company engineering problems and turn winning submissions into Skill Passport evidence">
      <div className="space-y-6">
        {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-500">{msg}</div>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {challenges.map((c) => (
            <div key={c.id} className="sb-card p-5 space-y-3">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase text-indigo-500">{c.company_name} · {c.difficulty}</span>
                  <h2 className="font-bold text-base mt-0.5">{c.title}</h2>
                </div>
                <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-amber-500">+{c.reward_xp} XP</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{c.description}</p>
              <div className="text-xs space-y-1">
                <div className="font-semibold">Deliverables:</div>
                {(c.deliverables || []).map((d: string, i: number) => <div key={i} className="text-slate-500">• {d}</div>)}
              </div>
              <div className="flex justify-between items-center text-xs pt-2">
                <span className="text-emerald-500 font-semibold">{c.prize_label}</span>
                <button onClick={() => setSelected(selected === c.id ? null : c.id)} className="sb-btn-primary text-xs py-1.5">
                  <Code2 className="h-3.5 w-3.5" /> Submit Solution
                </button>
              </div>
              {selected === c.id && (
                <div className="pt-2 space-y-2 border-t border-slate-200 dark:border-slate-800">
                  <input className="sb-input text-xs font-mono" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="GitHub repo URL or demo://..." />
                  <textarea className="sb-input text-xs h-16" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Briefly describe architecture & metrics" />
                  <button onClick={() => submit(c.id)} className="sb-btn-primary text-xs py-1.5"><Send className="h-3.5 w-3.5" /> Submit for Evaluation</button>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="sb-card p-5 space-y-3">
          <h3 className="font-bold text-sm">My Submissions ({mySubs.length})</h3>
          {mySubs.length === 0 ? <p className="text-xs text-slate-500">No submissions yet.</p> : mySubs.map((s) => (
            <div key={s.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <div className="font-bold">{s.challenge_title}</div>
                <div className="text-slate-500 font-mono">{s.repo_url}</div>
                {s.company_feedback && <div className="text-emerald-500 mt-1">Feedback: {s.company_feedback}</div>}
              </div>
              <div className="font-mono font-bold text-right">
                <div>Auto: {s.auto_score}/100</div>
                {s.company_score !== null && <div className="text-emerald-500">Company: {s.company_score}/100</div>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Code2 } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function CompanyChallengesPage() {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [subs, setSubs] = useState<any[]>([]);

  const { data: challenges = [] } = useQuery<any[]>({ queryKey: ["rec-challenges"], queryFn: () => apiFetch("/api/recruiter/challenges") });

  const publish = async () => {
    await apiFetch("/api/recruiter/challenges", {
      method: "POST",
      body: JSON.stringify({ title, description: desc, deliverables: ["GitHub repo", "Tests", "README"], skill_tags: ["python", "fastapi"] }),
    });
    setTitle(""); setDesc("");
    qc.invalidateQueries({ queryKey: ["rec-challenges"] });
  };

  const loadSubs = async (id: string) => {
    setSelected(id);
    const data = await apiFetch(`/api/recruiter/challenges/${id}/submissions`);
    setSubs(data);
  };

  const award = async (subId: string) => {
    await apiFetch(`/api/recruiter/challenges/submissions/${subId}/review`, {
      method: "POST",
      body: JSON.stringify({ company_score: 88, company_feedback: "Strong modular architecture & verified test coverage.", award_credential_evidence: true }),
    });
    if (selected) loadSubs(selected);
  };

  return (
    <PortalShell title="Proof-of-Work Challenge Reviews" subtitle="Publish practical challenges and turn top submissions into verified Skill Passport credentials">
      <div className="space-y-5">
        <div className="sb-card p-5 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-2"><Code2 className="h-4 w-4 text-indigo-500" /> Publish Challenge</h2>
          <input className="sb-input text-xs" placeholder="Challenge title" value={title} onChange={(e) => setTitle(e.target.value)} />
          <textarea className="sb-input text-xs h-16" placeholder="Practical problem description" value={desc} onChange={(e) => setDesc(e.target.value)} />
          <button onClick={publish} disabled={!title.trim()} className="sb-btn-primary text-xs">Publish Challenge</button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {challenges.map((c) => (
            <div key={c.id} className="sb-card p-4 flex justify-between items-center text-xs">
              <div>
                <div className="font-bold text-sm">{c.title}</div>
                <div className="text-slate-500">{c.difficulty} · {c.submission_count} submission(s)</div>
              </div>
              <button onClick={() => loadSubs(c.id)} className="sb-btn-secondary py-1.5 text-xs">Inspect Submissions</button>
            </div>
          ))}
        </div>

        {selected && (
          <div className="sb-card p-5 space-y-3">
            <h3 className="font-bold text-sm">Submissions ({subs.length})</h3>
            {subs.length === 0 ? <p className="text-xs text-slate-500">No submissions yet.</p> : subs.map((s) => (
              <div key={s.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div>
                  <div className="font-bold">{s.student_name}</div>
                  <div className="font-mono text-slate-500">{s.repo_url} · Auto: {s.auto_score}/100</div>
                </div>
                <button onClick={() => award(s.id)} className="sb-btn-primary text-xs py-1.5">Approve & Award Passport Evidence</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

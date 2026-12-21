import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Flame, MessageSquare, Trophy, Users } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function GrowthHubPage() {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [msg, setMsg] = useState("");

  const { data: gam } = useQuery<any>({ queryKey: ["gamification"], queryFn: () => apiFetch("/api/student/gamification") });
  const { data: mentors = [] } = useQuery<any[]>({ queryKey: ["mentors"], queryFn: () => apiFetch("/api/student/mentors") });
  const { data: peers } = useQuery<any>({ queryKey: ["peers"], queryFn: () => apiFetch("/api/student/peers") });

  const reqMentor = async (id: string) => {
    await apiFetch(`/api/student/mentors/${id}/request`, { method: "POST", body: JSON.stringify({ goal: "Project & career review" }) });
    setMsg("Mentorship request sent!");
    qc.invalidateQueries({ queryKey: ["mentors"] });
  };

  const postPeer = async () => {
    if (!title.trim() || !content.trim()) return;
    await apiFetch("/api/student/peers/posts", { method: "POST", body: JSON.stringify({ post_type: "discussion", title, content, tags: ["collab"] }) });
    setTitle(""); setContent("");
    qc.invalidateQueries({ queryKey: ["peers"] });
  };

  return (
    <PortalShell title="Gamification, Mentorship & Peer Hub" subtitle="XP tracks consistency and community contribution — it NEVER inflates verified technical proficiency">
      <div className="space-y-6">
        {msg && <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-500">{msg}</div>}
        {gam && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="sb-card p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-500 font-bold"><Flame className="h-5 w-5" /> Level {gam.level} · {gam.xp} XP</div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-amber-500 to-emerald-500" style={{ width: `${Math.min(100, ((gam.xp % 250) / 250) * 100)}%` }} />
              </div>
              <div className="text-xs text-slate-500">{gam.integrity_note}</div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {(gam.badges || []).map((b: any) => (
                  <span key={b.name} className="rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-400">🏅 {b.name}</span>
                ))}
              </div>
            </div>

            <div className="lg:col-span-2 sb-card p-5 space-y-2">
              <h2 className="font-bold text-sm flex items-center gap-2"><Trophy className="h-4 w-4 text-amber-500" /> Community XP Leaderboard</h2>
              {gam.leaderboard.map((l: any) => (
                <div key={l.rank} className={`flex justify-between items-center rounded-xl px-3.5 py-2 text-xs ${l.is_me ? "bg-indigo-500/15 border border-indigo-500/30" : "bg-slate-50 dark:bg-slate-800/40"}`}>
                  <span><b>#{l.rank}</b> {l.name} <span className="text-slate-500">({l.domain})</span></span>
                  <span className="font-mono font-bold text-amber-500">Lv {l.level} · {l.xp} XP</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="sb-card p-5 space-y-3">
          <h2 className="font-bold text-sm flex items-center gap-2"><Users className="h-4 w-4 text-cyan-500" /> AI-Matched Industry Mentors</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {mentors.map((m) => (
              <div key={m.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold text-sm">{m.full_name}</span>
                  {m.recommended && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-500">Match</span>}
                </div>
                <div className="text-slate-500">{m.role_title} @ {m.company}</div>
                <p className="text-slate-600 dark:text-slate-400">{m.bio}</p>
                <div className="flex justify-between items-center pt-1">
                  <span className="text-[11px] text-slate-500">{m.availability}</span>
                  <button onClick={() => reqMentor(m.id)} disabled={!!m.request_status} className="sb-btn-secondary py-1 text-[11px]">
                    {m.request_status ? "Requested" : "Request Mentor"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="sb-card p-5 space-y-4">
          <h2 className="font-bold text-sm flex items-center gap-2"><MessageSquare className="h-4 w-4 text-indigo-500" /> Peer Code Reviews & Team Formation</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input className="sb-input text-xs" placeholder="Post title (e.g. Teammate for ML API)" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input className="sb-input text-xs" placeholder="Details / skills needed…" value={content} onChange={(e) => setContent(e.target.value)} />
            <button onClick={postPeer} className="sb-btn-primary text-xs">Publish Post</button>
          </div>
          <div className="space-y-2">
            {(peers?.posts || []).map((p: any) => (
              <div key={p.id} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-3.5 text-xs space-y-1">
                <div className="flex justify-between font-bold">
                  <span>{p.title}</span>
                  <span className="text-slate-500 font-normal">{p.author_name}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-400">{p.content}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PortalShell>
  );
}

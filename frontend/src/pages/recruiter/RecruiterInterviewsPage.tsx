import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { CalendarClock, EyeOff, PlayCircle, Video } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function RecruiterInterviewsPage() {
  const qc = useQueryClient();
  const [dateEdit, setDateEdit] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  const { data: interviews = [] } = useQuery<any[]>({
    queryKey: ["rec-interviews"],
    queryFn: () => apiFetch("/api/interviews"),
    refetchInterval: 8000,
  });

  const startExam = async (id: string, title: string) => {
    await apiFetch(`/api/interviews/${id}/start`, { method: "POST" });
    setMsg(`LIVE EXAM STARTED: "${title}" — Student notified instantly!`);
    qc.invalidateQueries({ queryKey: ["rec-interviews"] });
    qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
  };

  const reschedule = async (id: string) => {
    const dt = dateEdit[id];
    if (!dt) return;
    await apiFetch(`/api/interviews/${id}/schedule`, {
      method: "PATCH",
      body: JSON.stringify({ scheduled_at: new Date(dt).toISOString(), note: "Updated by recruiter." }),
    });
    setMsg("Interview/exam date updated and student alerted!");
    qc.invalidateQueries({ queryKey: ["rec-interviews"] });
  };

  return (
    <PortalShell title="Blind Exams & Live Interviews" subtitle="Alert students with exact exam dates/times and notify them instantly when you start the live session">
      <div className="space-y-4">
        {msg && <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-500">{msg}</div>}
        {interviews.length === 0 ? (
          <div className="sb-card p-8 text-center text-sm text-slate-500">
            No exams or interviews scheduled yet. Schedule one directly from your <Link to="/recruiter" className="text-indigo-500 underline">Recruiter Dashboard</Link> or <Link to="/recruiter/candidates" className="text-indigo-500 underline">Blind Talent Discovery</Link>.
          </div>
        ) : interviews.map((iv) => (
          <div key={iv.id} className={`sb-card p-5 space-y-3 ${iv.status === "live" ? "border-rose-500/50" : ""}`}>
            <div className="flex flex-wrap justify-between items-start gap-3">
              <div>
                <div className="font-bold flex items-center gap-2">
                  {iv.title}
                  {iv.blind_mode && <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-500"><EyeOff className="h-3 w-3" /> BLIND</span>}
                  {iv.status === "live" && <span className="rounded bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white animate-pulse">LIVE</span>}
                </div>
                <div className="text-xs text-ink/70 mt-0.5 font-medium">
                  Candidate: <b>{iv.student_name}</b> · Problem: {iv.question_title} · Scheduled: <b>{iv.scheduled_at ? new Date(iv.scheduled_at).toLocaleString() : "TBD"}</b>
                </div>
                <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] font-mono font-bold">
                  {iv.ai_auto_score !== null && iv.ai_auto_score !== undefined && (
                    <span className="rounded-lg border-2 border-ink bg-peacock-100 px-2 py-0.5">AI Score: {iv.ai_auto_score}/100</span>
                  )}
                  {iv.technical_score !== null && iv.technical_score !== undefined && (
                    <span className="rounded-lg border-2 border-ink bg-haldi-200 px-2 py-0.5">Final Score: {iv.technical_score}/100</span>
                  )}
                  {iv.time_taken_seconds > 0 && (
                    <span className="rounded-lg border-2 border-ink bg-bsky-100 px-2 py-0.5">
                      Time: {Math.floor(iv.time_taken_seconds / 60)}m {iv.time_taken_seconds % 60}s
                    </span>
                  )}
                  {(iv.status === "submitted" || iv.status === "completed") && (
                    <span className={`rounded-lg border-2 border-ink px-2 py-0.5 ${iv.tab_switch_count > 0 ? "bg-rani-200" : "bg-paper"}`}>
                      Tab Switches: {iv.tab_switch_count ?? 0}
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {iv.status !== "live" && iv.status !== "completed" && (
                  <button onClick={() => startExam(iv.id, iv.title)} className="sb-btn-primary text-xs py-1.5">
                    <PlayCircle className="h-4 w-4" /> Start Exam & Alert Student
                  </button>
                )}
                <Link to={`/interview/${iv.id}`} className="sb-btn-secondary text-xs py-1.5">
                  <Video className="h-4 w-4" /> Open Live Room / Evaluate
                </Link>
              </div>
            </div>
            {iv.status !== "completed" && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                <CalendarClock className="h-3.5 w-3.5 text-indigo-400" />
                <input
                  type="datetime-local"
                  className="sb-input w-auto py-1 text-xs"
                  value={dateEdit[iv.id] || ""}
                  onChange={(e) => setDateEdit((d) => ({ ...d, [iv.id]: e.target.value }))}
                />
                <button onClick={() => reschedule(iv.id)} disabled={!dateEdit[iv.id]} className="sb-btn-secondary py-1 text-xs">
                  Update Date & Alert Student
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </PortalShell>
  );
}

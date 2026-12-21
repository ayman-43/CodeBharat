import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertOctagon, CalendarClock, Code2, EyeOff, Video } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function StudentInterviewsPage() {
  const { data: interviews = [] } = useQuery<any[]>({
    queryKey: ["my-interviews"],
    queryFn: () => apiFetch("/api/interviews"),
    refetchInterval: 8000,
  });

  return (
    <PortalShell title="Blind Exams & Live Coding Interviews" subtitle="Real-time alerts when recruiters schedule exam dates or launch a live coding session">
      <div className="space-y-5">
        <div className="sb-card p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm">
            <div className="font-bold">Open Practice Coding Sandbox</div>
            <div className="text-xs text-slate-500">Test Python code against live stdin/stdout before joining a recruiter session.</div>
          </div>
          <Link to="/interview/practice" className="sb-btn-primary text-xs"><Code2 className="h-4 w-4" /> Open Coding Compiler</Link>
        </div>

        <div className="space-y-3">
          {interviews.length === 0 ? (
            <div className="sb-card p-8 text-center text-sm text-slate-500">
              No exams or interviews scheduled yet. Apply to jobs on <Link to="/student/opportunities" className="text-indigo-500 underline">Jobs & ATS</Link> — you&apos;ll be notified right away when recruiters schedule dates or start an exam!
            </div>
          ) : (
            interviews.map((iv) => {
              const isTerminated = iv.status === "terminated";
              return (
              <div
                key={iv.id}
                className={`sb-card p-5 flex flex-wrap items-center justify-between gap-4 ${iv.status === "live" ? "border-rose-500 bg-rose-500/5" : ""}`}
                style={isTerminated ? { backgroundColor: "#FFE0EC" } : undefined}
              >
                <div className="space-y-1">
                  <div className="font-bold text-base flex flex-wrap items-center gap-2">
                    {iv.title}
                    {iv.status === "live" && <span className="rounded-full bg-rose-500 px-2.5 py-0.5 text-[10px] font-bold text-white animate-pulse">LIVE NOW</span>}
                    {isTerminated && (
                      <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 text-[10px] font-black text-white" style={{ backgroundColor: "#FF3D8B" }}>
                        <AlertOctagon className="h-3 w-3" /> TERMINATED · FAILED (0/100)
                      </span>
                    )}
                    {iv.blind_mode && <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-500"><EyeOff className="h-3 w-3" /> Blind Fair Exam</span>}
                  </div>
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5 text-indigo-400" /> {iv.scheduled_at ? new Date(iv.scheduled_at).toLocaleString() : "TBD"}</span>
                    <span>· Interviewer: {iv.recruiter_name}</span>
                    <span>· {iv.duration_minutes} min</span>
                    <span>· Webcam + Screen + Strict Tab Lock</span>
                    <span>· Status: <b>{iv.status}</b></span>
                  </div>
                  {isTerminated && iv.evaluation_report?.termination_detail && (
                    <div className="text-xs font-bold text-ink">{iv.evaluation_report.termination_detail}</div>
                  )}
                  {iv.technical_score !== null && !isTerminated && (
                    <div className="text-xs text-emerald-500 font-mono">
                      Evaluated — Tech: {iv.technical_score}/100 · Comm: {iv.communication_score}/100
                    </div>
                  )}
                </div>
                <Link
                  to={`/interview/${iv.id}`}
                  className={`sb-btn-primary text-xs ${iv.status === "live" ? "from-rose-600 to-amber-600" : ""}`}
                >
                  <Video className="h-4 w-4" /> {isTerminated ? "View Termination Report" : iv.status === "live" ? "JOIN EXAM NOW" : "Enter Room"}
                </Link>
              </div>
              );
            })
          )}
        </div>
      </div>
    </PortalShell>
  );
}

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Bell, Briefcase, CalendarClock, Code2, EyeOff, PlayCircle, Users, Video } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";
import { cn, statusColor } from "../../lib/utils";

export default function RecruiterDashboard() {
  const qc = useQueryClient();
  const [schedDate, setSchedDate] = useState<string>(() => {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [msg, setMsg] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data } = useQuery<any>({
    queryKey: ["recruiter-dashboard"],
    queryFn: () => apiFetch("/api/recruiter/dashboard"),
    refetchInterval: 8000,
  });

  const scheduleSingle = async (app: any, startNow: boolean) => {
    setBusyId(app.application_id);
    setMsg("");
    try {
      const iv = await apiFetch("/api/interviews", {
        method: "POST",
        body: JSON.stringify({
          student_id: app.student_id,
          job_id: app.job_id,
          title: `Blind Coding Exam — ${app.job_title}`,
          duration_minutes: 45,
          scheduled_at: new Date(schedDate).toISOString(),
          blind_mode: true,
          exam_type: "blind_exam",
        }),
      });
      if (startNow) {
        await apiFetch(`/api/interviews/${iv.id}/start`, { method: "POST" });
        setMsg(`LIVE EXAM STARTED for ${app.candidate_label}! Student alerted immediately.`);
      } else {
        setMsg(`Exam scheduled for ${app.candidate_label} on ${new Date(schedDate).toLocaleString()}. Student notified!`);
      }
      qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      qc.invalidateQueries({ queryKey: ["rec-interviews"] });
    } catch (e: any) {
      setMsg(`Error: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  const startExistingExam = async (ivId: string, label: string) => {
    setBusyId(ivId);
    try {
      await apiFetch(`/api/interviews/${ivId}/start`, { method: "POST" });
      setMsg(`LIVE EXAM STARTED! ${label} received a real-time alert to join now.`);
      qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
    } finally {
      setBusyId(null);
    }
  };

  const bulkJobExam = async (job: any, startImmediately: boolean) => {
    setBusyId(job.job_id);
    setMsg("");
    try {
      const res = await apiFetch("/api/interviews/bulk-exam", {
        method: "POST",
        body: JSON.stringify({
          job_id: job.job_id,
          title: `Blind Technical Exam — ${job.title}`,
          scheduled_at: new Date(schedDate).toISOString(),
          duration_minutes: 45,
          blind_mode: true,
          start_immediately: startImmediately,
        }),
      });
      setMsg(
        startImmediately
          ? `LIVE EXAM STARTED for all ${res.count} applicant(s) of "${job.title}" — everyone notified!`
          : `Blind exam date alerted to all ${res.count} applicant(s) of "${job.title}"!`
      );
      qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
    } catch (e: any) {
      setMsg(`Error: ${e.message}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <PortalShell title={data?.company_name || "Recruiter Dashboard"} subtitle="Live applicant alerts, blind talent discovery, exam date scheduling & instant live-exam notifications">
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: "Total Applicants", val: data?.metrics?.total_applications ?? 0, icon: Users, bg: "bg-peacock-200" },
            { label: "Unread Alerts", val: data?.metrics?.unread_notifications ?? 0, icon: Bell, bg: "bg-rani-200" },
            { label: "Open Roles", val: data?.metrics?.open_jobs ?? 0, icon: Briefcase, bg: "bg-bsky-200" },
            { label: "Scheduled Exams", val: data?.metrics?.interviews_scheduled ?? 0, icon: CalendarClock, bg: "bg-haldi-200" },
            { label: "Live Exams Now", val: data?.metrics?.live_exams ?? 0, icon: PlayCircle, bg: "bg-paper" },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className={`sb-card p-4 space-y-1 ${k.bg}`}>
                <div className="flex justify-between text-xs font-bold text-ink/75"><span>{k.label}</span><Icon className="h-4 w-4 text-ink" /></div>
                <div className="text-2xl font-display font-black font-mono text-ink">{k.val}</div>
              </div>
            );
          })}
        </div>

        {msg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-500">
            {msg}
          </div>
        )}

        {/* Exam Date Picker & Per-Job Applicant Breakdown */}
        <div className="sb-card p-5 space-y-4 border-indigo-500/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-sm flex items-center gap-2"><CalendarClock className="h-4 w-4 text-indigo-400" /> Applicants Per Job & Bulk Blind Exam Scheduler</h2>
              <p className="text-xs text-slate-500">Pick an exam/interview date & time, then alert all applicants or start the live blind coding exam instantly.</p>
            </div>
            <input
              type="datetime-local"
              value={schedDate}
              onChange={(e) => setSchedDate(e.target.value)}
              className="sb-input w-auto text-xs"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {(data?.per_job_counts || []).map((j: any) => (
              <div key={j.job_id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div className="font-bold text-sm">{j.title}</div>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold font-mono text-emerald-500 shrink-0">
                    {j.applicant_count} applied
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={j.applicant_count === 0 || busyId === j.job_id}
                    onClick={() => bulkJobExam(j, false)}
                    className="sb-btn-secondary py-1.5 text-[11px] flex-1"
                  >
                    <CalendarClock className="h-3.5 w-3.5" /> Alert Exam Date
                  </button>
                  <button
                    disabled={j.applicant_count === 0 || busyId === j.job_id}
                    onClick={() => bulkJobExam(j, true)}
                    className="sb-btn-primary py-1.5 text-[11px] flex-1"
                  >
                    <PlayCircle className="h-3.5 w-3.5" /> Start Exam Now
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Who Applied (Blind Talent Mode) */}
        <div className="sb-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-sm flex items-center gap-2"><EyeOff className="h-4 w-4 text-emerald-500" /> Students Who Applied ({(data?.recent_applicants || []).length})</h2>
            <Link to="/recruiter/interviews" className="text-xs text-indigo-400 hover:underline">Manage All Exams / Interviews →</Link>
          </div>
          {(data?.recent_applicants || []).length === 0 ? (
            <p className="text-xs text-slate-500">No applications received yet. As soon as students apply, you&apos;ll see them here and get a live bell notification.</p>
          ) : (
            <div className="space-y-2.5">
              {data.recent_applicants.map((a: any) => (
                <div key={a.application_id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-bold text-sm flex items-center gap-2">
                      {a.candidate_label}
                      {a.blind_active && <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-500">BLIND</span>}
                      <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-semibold", statusColor(a.stage))}>{a.stage.replace("_", " ")}</span>
                    </div>
                    <div className="text-slate-500">
                      Applied for <b>{a.job_title}</b> · Match: <b className="font-mono text-emerald-500">{a.match_score}%</b>
                      {a.interview_scheduled_at && ` · Exam Date: ${new Date(a.interview_scheduled_at).toLocaleString()}`}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!a.interview_id ? (
                      <>
                        <button disabled={busyId === a.application_id} onClick={() => scheduleSingle(a, false)} className="sb-btn-secondary py-1.5 text-[11px]">
                          <CalendarClock className="h-3.5 w-3.5" /> Schedule Exam
                        </button>
                        <button disabled={busyId === a.application_id} onClick={() => scheduleSingle(a, true)} className="sb-btn-primary py-1.5 text-[11px]">
                          <PlayCircle className="h-3.5 w-3.5" /> Start Blind Exam
                        </button>
                      </>
                    ) : a.interview_status === "live" ? (
                      <Link to={`/interview/${a.interview_id}`} className="sb-btn-primary py-1.5 text-[11px] from-rose-600 to-amber-600">
                        <Video className="h-3.5 w-3.5" /> LIVE — Enter Room
                      </Link>
                    ) : (
                      <>
                        <button disabled={busyId === a.interview_id} onClick={() => startExistingExam(a.interview_id, a.candidate_label)} className="sb-btn-primary py-1.5 text-[11px]">
                          <PlayCircle className="h-3.5 w-3.5" /> Start Exam & Notify
                        </button>
                        <Link to={`/interview/${a.interview_id}`} className="sb-btn-secondary py-1.5 text-[11px]">
                          Open Room
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Link to="/recruiter/candidates" className="sb-card p-4 hover:border-indigo-500 transition flex items-center gap-3 text-xs">
            <Users className="h-5 w-5 text-emerald-500" />
            <div><div className="font-bold text-sm">Blind Talent Discovery</div><div className="text-slate-500">Invite any verified candidate directly.</div></div>
          </Link>
          <Link to="/recruiter/challenges" className="sb-card p-4 hover:border-indigo-500 transition flex items-center gap-3 text-xs">
            <Code2 className="h-5 w-5 text-indigo-400" />
            <div><div className="font-bold text-sm">Proof-of-Work Challenge Reviews</div><div className="text-slate-500">Review submissions and award verified credentials.</div></div>
          </Link>
        </div>
      </div>
    </PortalShell>
  );
}

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { AlertOctagon, CalendarClock, CheckSquare, Code2, EyeOff, Monitor, PlayCircle, Plus, Square, Trash2, Video } from "lucide-react";
import { ExaminerMonitorTile } from "../../components/ExaminerMonitorTile";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

interface TestCaseRow {
  stdin: string;
  expected_stdout: string;
  is_hidden: boolean;
}

/**
 * Satark-style Live Coding Exam Builder & Submissions Monitor
 * Recruiter picks applied students, writes custom coding question + test cases,
 * schedules or starts instantly with tab-switch detection & AI auto-grading.
 */
export default function RecruiterInterviewsPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();

  const { data: dash } = useQuery<any>({ queryKey: ["recruiter-dashboard"], queryFn: () => apiFetch("/api/recruiter/dashboard") });
  const { data: interviews = [] } = useQuery<any[]>({
    queryKey: ["rec-interviews"],
    queryFn: () => apiFetch("/api/interviews"),
    refetchInterval: 8000,
  });
  const { data: existingQs = [] } = useQuery<any[]>({
    queryKey: ["coding-questions"],
    queryFn: () => apiFetch("/api/interviews/questions"),
  });

  const [examTitle, setExamTitle] = useState("Live Blind Coding Exam");
  const [jobId, setJobId] = useState(params.get("job") || "");
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [duration, setDuration] = useState(30);
  const [schedDate, setSchedDate] = useState<string>(() => {
    const d = new Date(Date.now() + 3600 * 1000);
    d.setMinutes(0, 0, 0);
    return d.toISOString().slice(0, 16);
  });
  const [blindMode, setBlindMode] = useState(true);
  const [qMode, setQMode] = useState<"custom" | "existing">("custom");
  const [existingQId, setExistingQId] = useState("");
  const [qTitle, setQTitle] = useState("");
  const [qPrompt, setQPrompt] = useState("");
  const [qDiff, setQDiff] = useState("medium");
  const [qSkill, setQSkill] = useState("python");
  const [testCases, setTestCases] = useState<TestCaseRow[]>([
    { stdin: "5\n", expected_stdout: "25", is_hidden: false },
  ]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const pre = params.get("students");
    if (pre) setSelectedStudents(pre.split(",").filter(Boolean));
  }, [params]);

  const applicants: any[] = dash?.recent_applicants || [];
  const uniqueApplicants = Array.from(new Map(applicants.map((a) => [a.student_id, a])).values());
  const liveExams = interviews.filter((iv) => iv.status === "live");

  const toggleStudent = (sid: string) => {
    setSelectedStudents((p) => (p.includes(sid) ? p.filter((x) => x !== sid) : [...p, sid]));
  };

  const addTestCase = () => setTestCases((t) => [...t, { stdin: "", expected_stdout: "", is_hidden: false }]);
  const removeTestCase = (idx: number) => setTestCases((t) => t.filter((_, i) => i !== idx));

  const launchExam = async (startImmediately: boolean) => {
    if (selectedStudents.length === 0) {
      setMsg("Select at least one applied student first.");
      return;
    }
    if (qMode === "custom" && (!qTitle.trim() || !qPrompt.trim())) {
      setMsg("Enter your coding question title and prompt (or switch to Existing Question).");
      return;
    }
    setBusy(true); setMsg("");
    try {
      const res = await apiFetch("/api/interviews/create-custom-exam", {
        method: "POST",
        body: JSON.stringify({
          job_id: jobId || undefined,
          title: examTitle,
          student_ids: selectedStudents,
          existing_question_id: qMode === "existing" ? existingQId : undefined,
          question_title: qMode === "custom" ? qTitle : "",
          question_prompt: qMode === "custom" ? qPrompt : "",
          difficulty: qDiff,
          skill_slug: qSkill,
          test_cases: qMode === "custom" ? testCases : [],
          duration_minutes: duration,
          scheduled_at: new Date(schedDate).toISOString(),
          blind_mode: blindMode,
          start_immediately: startImmediately,
        }),
      });
      setMsg(
        startImmediately
          ? `LIVE EXAM STARTED for ${res.count} student(s) — tab detection active & instant alerts sent!`
          : `Exam scheduled for ${res.count} student(s) — date/time alerts sent!`
      );
      qc.invalidateQueries({ queryKey: ["rec-interviews"] });
      qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
      qc.invalidateQueries({ queryKey: ["coding-questions"] });
    } catch (e: any) {
      setMsg(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const startExisting = async (id: string, title: string) => {
    await apiFetch(`/api/interviews/${id}/start`, { method: "POST" });
    setMsg(`LIVE EXAM STARTED: "${title}" — student alerted now!`);
    qc.invalidateQueries({ queryKey: ["rec-interviews"] });
  };

  const deleteExam = async (id: string, title: string) => {
    if (!window.confirm(`Delete exam "${title}" and its submissions?`)) return;
    await apiFetch(`/api/interviews/${id}`, { method: "DELETE" });
    setMsg(`Deleted exam "${title}".`);
    qc.invalidateQueries({ queryKey: ["rec-interviews"] });
    qc.invalidateQueries({ queryKey: ["recruiter-dashboard"] });
  };

  return (
    <PortalShell
      title="Live Coding Exam"
      subtitle="Add applied students, write your custom coding question & test cases, enable tab detection, and auto-grade submissions with AI (override anytime)"
    >
      <div className="space-y-6">
        {msg && <div className="rounded-xl border-[2.5px] border-ink bg-peacock-100 p-3 text-xs font-bold text-ink">{msg}</div>}

        {/* Live WebRTC Monitoring Wall */}
        <section className="sb-card p-5 space-y-3" style={{ backgroundColor: "#F4F6FF" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display font-bold text-base flex items-center gap-2">
              <Monitor className="h-5 w-5" /> Live Monitoring Wall (WebRTC Webcam + Screen Share)
            </h2>
            <span className="rounded-full border-2 border-ink bg-rani-200 px-3 py-0.5 text-[11px] font-bold">
              {liveExams.length} LIVE SESSION{liveExams.length === 1 ? "" : "S"} · STRICT TAB LOCK ON
            </span>
          </div>
          {liveExams.length === 0 ? (
            <div className="rounded-xl border-2 border-dashed border-ink/40 bg-paper p-5 text-xs text-ink/70 font-medium">
              No students are currently in a live exam. Start an exam below — each student&apos;s <b>live webcam</b> and <b>screen share</b> will stream straight into this monitoring wall in real time. Switching tabs instantly terminates their exam (FAILED 0/100).
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {liveExams.map((iv) => (
                <ExaminerMonitorTile
                  key={iv.id}
                  interview={iv}
                  onTerminated={() => qc.invalidateQueries({ queryKey: ["rec-interviews"] })}
                />
              ))}
            </div>
          )}
        </section>

        {/* Custom Exam Builder */}
        <div className="sb-card p-6 space-y-5 bg-paper">
          <h2 className="font-display font-bold text-base flex items-center gap-2">
            <Code2 className="h-5 w-5" /> Create &amp; Launch Coding Exam
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="font-bold">Exam Title</label>
              <input className="sb-input mt-1 text-xs" value={examTitle} onChange={(e) => setExamTitle(e.target.value)} />
            </div>
            <div>
              <label className="font-bold">Duration (minutes)</label>
              <input type="number" min={5} max={180} className="sb-input mt-1 text-xs font-mono" value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
            </div>
            <div>
              <label className="font-bold">Date &amp; Time Alert</label>
              <input type="datetime-local" className="sb-input mt-1 text-xs" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
              <input type="checkbox" checked={blindMode} onChange={(e) => setBlindMode(e.target.checked)} className="h-4 w-4" />
              Blind Fair Mode (hide student identity until evaluated)
            </label>
            <span className="rounded-full border-2 border-ink bg-haldi-200 px-3 py-0.5 font-bold">
              Webcam + Screen (WebRTC/WS) + AI Face Check + Tab Auto-Fail: ON
            </span>
          </div>

          {/* Step 1: Select Applied Students */}
          <div className="border-t-2 border-ink/15 pt-4 space-y-2">
            <div className="font-bold text-xs">1. Select Applied Students ({selectedStudents.length} selected)</div>
            <div className="flex flex-wrap gap-2">
              {uniqueApplicants.length === 0 ? (
                <span className="text-xs text-ink/60">No students have applied yet.</span>
              ) : (
                uniqueApplicants.map((a) => {
                  const sel = selectedStudents.includes(a.student_id);
                  return (
                    <button
                      key={a.student_id}
                      type="button"
                      onClick={() => toggleStudent(a.student_id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border-2 border-ink px-3 py-1.5 text-xs font-bold transition ${sel ? "bg-haldi shadow-sticker-sm" : "bg-stone"}`}
                    >
                      {sel ? <CheckSquare className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
                      {a.candidate_label} <span className="opacity-65">({a.match_score}%)</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Step 2: Author Custom Coding Question OR Pick Existing */}
          <div className="border-t-2 border-ink/15 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-xs">2. Coding Question &amp; Automated Test Cases</div>
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setQMode("custom")} className={`rounded-lg border-2 border-ink px-3 py-1 text-xs font-bold ${qMode === "custom" ? "bg-rani-200" : "bg-paper"}`}>Write Custom Question</button>
                <button type="button" onClick={() => setQMode("existing")} className={`rounded-lg border-2 border-ink px-3 py-1 text-xs font-bold ${qMode === "existing" ? "bg-rani-200" : "bg-paper"}`}>Pick Existing</button>
              </div>
            </div>

            {qMode === "existing" ? (
              <select className="sb-input text-xs" value={existingQId} onChange={(e) => setExistingQId(e.target.value)}>
                <option value="">— Choose a saved coding question —</option>
                {existingQs.map((q) => <option key={q.id} value={q.id}>{q.title} ({q.difficulty} · {q.skill_slug})</option>)}
              </select>
            ) : (
              <div className="rounded-2xl border-2 border-ink bg-stone p-4 space-y-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input className="sb-input text-xs" placeholder="Question Title (e.g. Reverse Words)" value={qTitle} onChange={(e) => setQTitle(e.target.value)} />
                  <select className="sb-input text-xs" value={qDiff} onChange={(e) => setQDiff(e.target.value)}>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                  <input className="sb-input text-xs font-mono" placeholder="Skill tag (e.g. python, dsa)" value={qSkill} onChange={(e) => setQSkill(e.target.value)} />
                </div>
                <textarea className="sb-input text-xs h-24" placeholder="Write the full coding problem prompt, input format & output format…" value={qPrompt} onChange={(e) => setQPrompt(e.target.value)} />
                <div className="space-y-2">
                  <div className="flex items-center justify-between font-bold">
                    <span>Automated Test Cases</span>
                    <button type="button" onClick={addTestCase} className="inline-flex items-center gap-1 underline"><Plus className="h-3.5 w-3.5" /> Add Case</button>
                  </div>
                  {testCases.map((tc, i) => (
                    <div key={i} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input className="sb-input sm:col-span-5 font-mono text-[11px] py-1.5" placeholder="stdin (e.g. 5)" value={tc.stdin} onChange={(e) => setTestCases((rows) => rows.map((r, ri) => ri === i ? { ...r, stdin: e.target.value } : r))} />
                      <input className="sb-input sm:col-span-5 font-mono text-[11px] py-1.5" placeholder="expected stdout (e.g. 25)" value={tc.expected_stdout} onChange={(e) => setTestCases((rows) => rows.map((r, ri) => ri === i ? { ...r, expected_stdout: e.target.value } : r))} />
                      <button type="button" onClick={() => removeTestCase(i)} className="sm:col-span-2 sb-btn-secondary py-1.5 text-[11px]" disabled={testCases.length <= 1}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button disabled={busy} onClick={() => launchExam(false)} className="sb-btn-secondary text-xs">
              <CalendarClock className="h-4 w-4" /> Schedule Exam &amp; Alert Date
            </button>
            <button disabled={busy} onClick={() => launchExam(true)} className="sb-btn-primary text-xs">
              <PlayCircle className="h-4 w-4" /> Start Exam Now &amp; Notify Students
            </button>
          </div>
        </div>

        {/* Active & Submitted Exams Monitor */}
        <div className="space-y-3">
          <h2 className="font-display font-bold text-base">Active &amp; Submitted Exams ({interviews.length})</h2>
          {interviews.length === 0 ? (
            <div className="sb-card p-6 text-xs text-ink/60">No exams created yet.</div>
          ) : (
            interviews.map((iv) => {
              const isTerminated = iv.status === "terminated";
              return (
              <div
                key={iv.id}
                className={`sb-card p-5 flex flex-wrap justify-between items-center gap-3 ${iv.status === "live" ? "bg-rani-100" : ""}`}
                style={isTerminated ? { backgroundColor: "#FFE0EC" } : undefined}
              >
                <div className="space-y-1">
                  <div className="font-bold flex flex-wrap items-center gap-2 text-sm">
                    {iv.title}
                    {iv.blind_mode && <span className="inline-flex items-center gap-1 rounded border border-ink bg-peacock-200 px-1.5 py-0.5 text-[10px]"><EyeOff className="h-3 w-3" /> BLIND</span>}
                    {isTerminated ? (
                      <span className="inline-flex items-center gap-1 rounded-full border-2 border-ink px-2.5 py-0.5 text-[10px] uppercase font-black text-white" style={{ backgroundColor: "#FF3D8B" }}>
                        <AlertOctagon className="h-3 w-3" /> TERMINATED · FAILED
                      </span>
                    ) : (
                      <span className="rounded-full border-2 border-ink bg-haldi-200 px-2 py-0.5 text-[10px] uppercase font-bold">{iv.status}</span>
                    )}
                    {iv.live_room?.student_online && !isTerminated && (
                      <span className="rounded-full border-2 border-ink bg-peacock-200 px-2 py-0.5 text-[10px] font-bold">
                        CAM {iv.live_room.webcam_on ? "ON" : "OFF"} · SCREEN {iv.live_room.screen_on ? "ON" : "OFF"}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-ink/70">
                    Candidate: <b>{iv.student_name}</b> · Question: <b>{iv.question_title}</b> · {iv.duration_minutes} min
                  </div>
                  {isTerminated && iv.evaluation_report?.termination_detail && (
                    <div className="text-[11px] font-bold text-ink">{iv.evaluation_report.termination_detail}</div>
                  )}
                  <div className="flex flex-wrap gap-2 text-[11px] font-mono font-bold">
                    {iv.ai_auto_score !== null && iv.ai_auto_score !== undefined && (
                      <span className="rounded border-2 border-ink bg-peacock-100 px-2 py-0.5">AI Score: {iv.ai_auto_score}/100</span>
                    )}
                    {iv.technical_score !== null && iv.technical_score !== undefined && (
                      <span className={`rounded border-2 border-ink px-2 py-0.5 ${isTerminated ? "bg-rani text-white" : "bg-haldi"}`}>
                        Final: {iv.technical_score}/100 {isTerminated ? "(FAILED)" : ""}
                      </span>
                    )}
                    {iv.time_taken_seconds > 0 && (
                      <span className="rounded border-2 border-ink bg-bsky-100 px-2 py-0.5">
                        Time: {Math.floor(iv.time_taken_seconds / 60)}m {iv.time_taken_seconds % 60}s
                      </span>
                    )}
                    <span className={`rounded border-2 border-ink px-2 py-0.5 ${iv.tab_switch_count > 0 ? "bg-rani-200" : "bg-paper"}`}>
                      Tabs: {iv.tab_switch_count ?? 0}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {iv.status === "scheduled" && (
                    <button onClick={() => startExisting(iv.id, iv.title)} className="sb-btn-primary text-xs py-1.5">
                      <PlayCircle className="h-4 w-4" /> Start Now
                    </button>
                  )}
                  <Link to={`/interview/${iv.id}`} className="sb-btn-secondary text-xs py-1.5">
                    <Video className="h-4 w-4" /> {iv.status === "live" ? "Monitor Live" : "Review / Override Marks"}
                  </Link>
                  <button
                    type="button"
                    onClick={() => deleteExam(iv.id, iv.title)}
                    className="sb-btn-secondary py-1.5 px-2.5 text-xs hover:bg-rani-200"
                    title="Delete exam"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              );
            })
          )}
        </div>
      </div>
    </PortalShell>
  );
}

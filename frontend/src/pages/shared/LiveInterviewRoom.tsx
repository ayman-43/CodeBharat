import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  Maximize2,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
} from "lucide-react";
import { CodeEditorPanel } from "../../components/CodeEditorPanel";
import { useAuth } from "../../context/AuthContext";
import { apiFetch, getToken } from "../../lib/api";

function fmtTime(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export default function LiveInterviewRoom() {
  const { interviewId } = useParams();
  const isPractice = interviewId === "practice";
  const { user } = useAuth();
  const isRecruiterView = user?.role === "recruiter" || user?.role === "admin";

  const [iv, setIv] = useState<any>(null);
  const [language, setLanguage] = useState("python");
  const [code, setCode] = useState(
    'target = int(input().strip())\nnums = list(map(int, input().strip().split()))\nseen = {}\nfor i, n in enumerate(nums):\n    if target - n in seen:\n        print(f"{seen[target-n]} {i}")\n        break\n    seen[n] = i\n'
  );
  const [stdin, setStdin] = useState("9\n2 7 11 15\n");
  const [runOut, setRunOut] = useState<any>(null);
  const [consentOk, setConsentOk] = useState(isPractice || isRecruiterView);
  const [chat, setChat] = useState<any[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [aiFollowups, setAiFollowups] = useState<string[]>([]);
  const [evalTech, setEvalTech] = useState<number>(80);
  const [evalComm, setEvalComm] = useState<number>(78);
  const [evalSummary, setEvalSummary] = useState("");
  const [evalSavedMsg, setEvalSavedMsg] = useState("");

  // Live Timer & Advisory Proctoring Counters
  const [elapsed, setElapsed] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [pasteAttempts, setPasteAttempts] = useState(0);
  const [fullscreenExits, setFullscreenExits] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [proctorAlert, setProctorAlert] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const loadInterview = () => {
    if (isPractice || !interviewId) return;
    apiFetch(`/api/interviews/${interviewId}`)
      .then((data) => {
        setIv(data);
        setConsentOk(data.consent_accepted || isRecruiterView);
        if (isRecruiterView && data.submissions?.[0]?.source_code) {
          setCode(data.submissions[0].source_code);
        } else if (data.question?.starter_code?.python) {
          setCode(data.question.starter_code.python);
        }
        if (data.technical_score !== null && data.technical_score !== undefined) {
          setEvalTech(data.technical_score);
        } else if (data.ai_auto_score !== null && data.ai_auto_score !== undefined) {
          setEvalTech(data.ai_auto_score);
        }
        if (data.communication_score !== null && data.communication_score !== undefined) {
          setEvalComm(data.communication_score);
        }
        setEvalSummary(data.evaluation_report?.summary || "");
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadInterview();
  }, [interviewId, isPractice]);

  useEffect(() => {
    if (!consentOk || iv?.status === "submitted" || iv?.status === "completed") return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [consentOk, iv?.status]);

  // WebSocket + Real Tab Detection / Blur / Fullscreen Exit Proctoring
  useEffect(() => {
    if (isPractice || !interviewId) return;
    const token = getToken();
    if (!token) return;
    const proto = window.location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${window.location.host}/api/interviews/ws/interview/${interviewId}?token=${token}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === "chat") setChat((c) => [...c, msg]);
        if (msg.type === "code_update" && msg.sender_id !== user?.id && !isRecruiterView) setCode(msg.code);
      } catch {}
    };
    wsRef.current = ws;

    const logEvent = (event_type: string, detail: string) => {
      if (isRecruiterView) return;
      setProctorAlert(detail);
      setTimeout(() => setProctorAlert(""), 6000);
      apiFetch(`/api/interviews/${interviewId}/event`, {
        method: "POST",
        body: JSON.stringify({ event_type, severity: "advisory", payload: { detail } }),
      }).catch(() => {});
    };

    const onVisibility = () => {
      if (document.hidden && consentOk && !isRecruiterView) {
        setTabSwitches((n) => {
          const next = n + 1;
          logEvent("tab_switch", `Tab switch detected (#${next}) — logged for recruiter advisory review.`);
          return next;
        });
      }
    };
    const onBlur = () => {
      if (consentOk && !isRecruiterView && !document.hidden) {
        setTabSwitches((n) => {
          const next = n + 1;
          logEvent("tab_blur", `Window focus lost (#${next}) — logged for recruiter advisory review.`);
          return next;
        });
      }
    };
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active && consentOk && !isRecruiterView) {
        setFullscreenExits((n) => {
          const next = n + 1;
          logEvent("fullscreen_exit", `Exited fullscreen mode (#${next}) — advisory event logged.`);
          return next;
        });
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      ws.close();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, [interviewId, isPractice, consentOk, isRecruiterView, user?.id]);

  const enterFullscreen = () => {
    document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const handleCodeChange = (v: string) => {
    setCode(v);
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "code_update", code: v }));
    }
  };

  const acceptConsent = async () => {
    if (interviewId && !isPractice) {
      await apiFetch(`/api/interviews/${interviewId}/consent`, { method: "POST" });
    }
    setConsentOk(true);
    enterFullscreen();
  };

  const runCode = async () => {
    const res = await apiFetch("/api/interviews/compiler/execute", {
      method: "POST",
      body: JSON.stringify({ language, code, stdin }),
    });
    setRunOut(res);
  };

  const submitSolution = async () => {
    if (!interviewId || isPractice) return;
    setSubmitting(true);
    try {
      const res = await apiFetch(`/api/interviews/${interviewId}/submit-code`, {
        method: "POST",
        body: JSON.stringify({
          language,
          code,
          time_taken_seconds: Math.max(1, elapsed),
          tab_switch_count: tabSwitches,
          paste_count: pasteAttempts,
          fullscreen_exit_count: fullscreenExits,
        }),
      });
      setRunOut(res);
      loadInterview();
    } finally {
      setSubmitting(false);
    }
  };

  const askFollowups = async () => {
    if (!interviewId || isPractice) return;
    const res = await apiFetch(`/api/interviews/${interviewId}/ai-followup`, {
      method: "POST",
      body: JSON.stringify({ code, context: iv?.question?.title || "" }),
    });
    setAiFollowups(res.questions || []);
  };

  const sendChat = () => {
    if (!chatInput.trim() || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: "chat", text: chatInput }));
    setChatInput("");
  };

  const saveEvaluation = async () => {
    if (!interviewId || isPractice) return;
    setEvalSavedMsg("");
    await apiFetch(`/api/interviews/${interviewId}/evaluate`, {
      method: "POST",
      body: JSON.stringify({
        technical_score: Number(evalTech),
        communication_score: Number(evalComm),
        summary: evalSummary,
        recommendation: Number(evalTech) >= 75 ? "hire" : "needs_more_evidence",
      }),
    });
    setEvalSavedMsg("Final score saved (overriding AI grade where adjusted) & student notified!");
    loadInterview();
  };

  const allocSeconds = (iv?.duration_minutes || 45) * 60;
  const remainingSeconds = Math.max(0, allocSeconds - elapsed);
  const latestSub = iv?.submissions?.[0];
  const aiEval = latestSub?.ai_evaluation || iv?.evaluation_report?.ai_auto_evaluation;

  return (
    <div className="min-h-screen graph-paper text-ink flex flex-col">
      <header
        className="border-b-[2.5px] border-ink px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30"
        style={{ backgroundColor: "#FFFFFF" }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <Link to={isRecruiterView ? "/recruiter/interviews" : "/student/interviews"} className="sb-btn-secondary py-1.5 px-3 text-xs whitespace-nowrap">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-sm truncate">{isPractice ? "Open Coding Compiler Sandbox" : iv?.title || "Live Coding Exam"}</h1>
            <div className="text-[11px] font-bold flex flex-wrap items-center gap-2 text-ink/70">
              <span className="inline-flex items-center gap-1 rounded-md border-2 border-ink bg-haldi-200 px-2 py-0.5 font-mono">
                <Clock className="h-3 w-3" /> Time Taken: {fmtTime(iv?.time_taken_seconds && isRecruiterView ? iv.time_taken_seconds : elapsed)}
              </span>
              {!isPractice && !isRecruiterView && (
                <span className="rounded-md border-2 border-ink bg-bsky-100 px-2 py-0.5 font-mono">
                  Left: {fmtTime(remainingSeconds)}
                </span>
              )}
              {!isPractice && (
                <span className={`rounded-md border-2 border-ink px-2 py-0.5 font-mono ${(isRecruiterView ? iv?.tab_switch_count : tabSwitches) > 0 ? "bg-rani-200" : "bg-peacock-100"}`}>
                  <Eye className="h-3 w-3 inline mr-1" />
                  Tab Switches: {isRecruiterView ? iv?.tab_switch_count ?? 0 : tabSwitches}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isPractice && !isRecruiterView && !isFullscreen && (
            <button onClick={enterFullscreen} className="sb-btn-secondary py-1.5 text-xs">
              <Maximize2 className="h-3.5 w-3.5" /> Fullscreen
            </button>
          )}
          <select className="sb-input py-1.5 text-xs w-28" value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="python">Python</option>
            <option value="c">C</option>
            <option value="cpp">C++</option>
            <option value="java">Java</option>
          </select>
          <button onClick={runCode} className="sb-btn-secondary py-1.5 text-xs whitespace-nowrap"><Play className="h-3.5 w-3.5" /> Run</button>
          {!isPractice && !isRecruiterView && (
            <button onClick={submitSolution} disabled={submitting} className="sb-btn-primary py-1.5 text-xs whitespace-nowrap">
              {submitting ? "AI Grading…" : "Submit Exam & Get AI Score"}
            </button>
          )}
        </div>
      </header>

      {proctorAlert && (
        <div className="border-b-[2.5px] border-ink px-5 py-2 text-xs font-bold flex items-center gap-2" style={{ backgroundColor: "#FF3D8B", color: "#1B1446" }}>
          <AlertTriangle className="h-4 w-4" /> {proctorAlert}
        </div>
      )}

      {!consentOk && (
        <div className="max-w-lg mx-auto my-14 sb-card p-7 space-y-4">
          <div className="flex items-center gap-2 font-display font-bold text-base"><ShieldCheck className="h-5 w-5" /> Exam Consent &amp; Proctoring Notice</div>
          <p className="text-xs font-medium text-ink/75 leading-relaxed">
            Once you enter, the exam timer starts immediately. Tab switches, window focus losses, paste attempts, and fullscreen exits are logged for the recruiter as <b>advisory signals</b> — never automatic disqualification. Your submission is graded automatically by AI (test correctness 55% + timing 15% + Groq code quality 30%), and the recruiter can review and adjust final marks.
          </p>
          <button onClick={acceptConsent} className="sb-btn-primary w-full py-3 text-xs">I Consent — Start Timed Exam</button>
        </div>
      )}

      {consentOk && (
        <main className="flex-1 p-4 lg:p-6 grid grid-cols-1 xl:grid-cols-3 gap-5 max-w-[1600px] w-full mx-auto">
          <div className="xl:col-span-2 space-y-4">
            {iv?.question && (
              <div className="sb-card p-4 space-y-1 text-xs">
                <div className="font-display font-bold text-sm flex items-center gap-2">
                  {iv.question.title}
                  <span className="rounded-full border-2 border-ink bg-haldi-200 px-2 py-0.5 text-[10px] uppercase">{iv.question.difficulty}</span>
                  {iv.status && <span className="rounded-full border-2 border-ink bg-peacock-100 px-2 py-0.5 text-[10px] uppercase">{iv.status}</span>}
                </div>
                <p className="text-ink/80 font-medium">{iv.question.prompt}</p>
              </div>
            )}

            <CodeEditorPanel
              language={language}
              value={code}
              onChange={handleCodeChange}
              onPasteAttempt={() => {
                if (!isPractice && !isRecruiterView && interviewId) {
                  setPasteAttempts((n) => n + 1);
                  setProctorAlert("Paste attempt inside editor logged (advisory).");
                  apiFetch(`/api/interviews/${interviewId}/event`, {
                    method: "POST",
                    body: JSON.stringify({ event_type: "paste_attempt", severity: "advisory", payload: {} }),
                  }).catch(() => {});
                }
              }}
            />

            {/* AI Auto-Evaluation Score Card */}
            {(runOut?.ai_evaluation || aiEval) && (
              <div className="sb-card p-5 space-y-3" style={{ backgroundColor: "#CCF0ED" }}>
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div className="font-display font-bold text-sm flex items-center gap-2">
                    <Sparkles className="h-4 w-4" /> AI Automatic Exam Grading
                  </div>
                  <span className="font-display text-2xl font-black font-mono">
                    {(runOut?.ai_auto_score ?? aiEval.ai_auto_score)}/100
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl border-2 border-ink bg-paper p-2">
                    <div className="text-[10px] font-bold">Tests (55%)</div>
                    <div className="font-mono font-black text-base">{(runOut?.ai_evaluation || aiEval).breakdown?.test_correctness}</div>
                  </div>
                  <div className="rounded-xl border-2 border-ink bg-paper p-2">
                    <div className="text-[10px] font-bold">Timing (15%)</div>
                    <div className="font-mono font-black text-base">{(runOut?.ai_evaluation || aiEval).breakdown?.timing_efficiency}</div>
                  </div>
                  <div className="rounded-xl border-2 border-ink bg-paper p-2">
                    <div className="text-[10px] font-bold">Code Quality (30%)</div>
                    <div className="font-mono font-black text-base">{(runOut?.ai_evaluation || aiEval).breakdown?.code_quality}</div>
                  </div>
                </div>
                <p className="text-xs font-medium">{(runOut?.ai_evaluation || aiEval).feedback}</p>
                <div className="text-[11px] font-bold rounded-lg border-2 border-ink bg-paper px-3 py-1.5">
                  Proctoring Summary: {(runOut?.ai_evaluation || aiEval).proctoring_summary}
                </div>
                <div className="text-[10px] font-mono opacity-75">Graded by: {(runOut?.ai_evaluation || aiEval).provider_used}</div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="sb-card p-4 space-y-2">
                <label className="text-xs font-bold">Custom Stdin</label>
                <textarea className="sb-input font-mono text-xs h-24" value={stdin} onChange={(e) => setStdin(e.target.value)} />
              </div>
              <div className="sb-card p-4 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-bold">Execution Output</span>
                  {runOut && <span className="font-mono text-[10px]">{runOut.sandbox_backend} · {runOut.execution_time_ms}ms</span>}
                </div>
                {runOut ? (
                  runOut.test_results ? (
                    <div className="space-y-1 text-xs">
                      <div className="font-bold">Tests: {runOut.passed_tests}/{runOut.total_tests} passed ({runOut.score}%)</div>
                      {runOut.test_results.map((tr: any) => (
                        <div key={tr.case} className="font-mono text-[11px] flex justify-between">
                          <span>Case {tr.case} {tr.is_hidden ? "(hidden)" : ""}</span>
                          <span className="font-bold" style={{ color: tr.passed ? "#00A396" : "#E0303A" }}>{tr.passed ? "PASS" : tr.status}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <pre className="rounded-lg border-2 border-ink bg-ink p-2.5 text-[11px] font-mono text-haldi max-h-28 overflow-auto whitespace-pre-wrap">
                      {runOut.stdout || runOut.stderr || "(no output)"}
                    </pre>
                  )
                ) : (
                  <p className="text-xs text-ink/60">Click Run to test inside the isolated Python sandbox.</p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {!isPractice && (
              <>
                <div className="sb-card p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span className="flex items-center gap-1.5"><Video className="h-4 w-4" /> Integrity Telemetry</span>
                    <span className="rounded-full border border-ink bg-peacock-200 px-2 py-0.5 text-[10px]">LIVE</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center font-mono text-[11px]">
                    <div className="rounded-lg border-2 border-ink bg-stone p-1.5">
                      <div className="text-[9px] font-bold">TABS</div>
                      <div className="font-black text-sm">{isRecruiterView ? iv?.tab_switch_count ?? 0 : tabSwitches}</div>
                    </div>
                    <div className="rounded-lg border-2 border-ink bg-stone p-1.5">
                      <div className="text-[9px] font-bold">PASTES</div>
                      <div className="font-black text-sm">{isRecruiterView ? iv?.paste_count ?? 0 : pasteAttempts}</div>
                    </div>
                    <div className="rounded-lg border-2 border-ink bg-stone p-1.5">
                      <div className="text-[9px] font-bold">FS EXIT</div>
                      <div className="font-black text-sm">{isRecruiterView ? iv?.fullscreen_exit_count ?? 0 : fullscreenExits}</div>
                    </div>
                  </div>
                </div>

                {isRecruiterView && (
                  <div className="sb-card p-4 space-y-3" style={{ backgroundColor: "#FFF1C2" }}>
                    <div className="font-display font-bold text-xs flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4" /> Recruiter Final Marks (AI Override)
                    </div>
                    <p className="text-[11px] font-medium">
                      AI Auto-Score: <b>{iv?.ai_auto_score ?? "Not submitted yet"}</b>. Keep it or change the marks below and publish to the student.
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="font-bold">Final Tech Score
                        <input type="number" min={0} max={100} className="sb-input mt-1 py-1 text-xs font-mono" value={evalTech} onChange={(e) => setEvalTech(Number(e.target.value))} />
                      </label>
                      <label className="font-bold">Comm Score
                        <input type="number" min={0} max={100} className="sb-input mt-1 py-1 text-xs font-mono" value={evalComm} onChange={(e) => setEvalComm(Number(e.target.value))} />
                      </label>
                    </div>
                    <textarea className="sb-input text-xs h-20" placeholder="Recruiter notes / reason for adjustment…" value={evalSummary} onChange={(e) => setEvalSummary(e.target.value)} />
                    <button onClick={saveEvaluation} className="sb-btn-primary w-full text-xs">Save Final Score &amp; Notify Student</button>
                    {evalSavedMsg && <div className="text-[11px] font-bold text-ink">{evalSavedMsg}</div>}
                  </div>
                )}

                <div className="sb-card p-4 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-xs flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> AI Follow-Up Prompts</span>
                    <button onClick={askFollowups} className="text-xs font-bold underline">Generate</button>
                  </div>
                  {aiFollowups.map((q, i) => (
                    <div key={i} className="rounded-lg border-2 border-ink bg-bsky-100 p-2.5 text-xs font-medium">{q}</div>
                  ))}
                </div>

                <div className="sb-card p-4 space-y-2">
                  <div className="font-bold text-xs">Live Interview Chat</div>
                  <div className="h-28 overflow-y-auto space-y-1.5 text-xs">
                    {chat.map((c, i) => (
                      <div key={i} className="rounded-lg border border-ink/20 bg-stone px-2.5 py-1.5">
                        <b>{c.sender_name}:</b> {c.text}
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input className="sb-input text-xs py-1.5" value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Type message…" />
                    <button onClick={sendChat} className="sb-btn-primary py-1.5 px-3"><Send className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </>
            )}

            <div className="rounded-xl border-2 border-ink bg-paper p-3 text-[11px] font-medium flex gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Python runs inside an isolated `-I` subprocess with AST safety checks &amp; timeout. Configure `SANDBOX_URL` for C, C++ &amp; Java.
            </div>
          </div>
        </main>
      )}
    </div>
  );
}

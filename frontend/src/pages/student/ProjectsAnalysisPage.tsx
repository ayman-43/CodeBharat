import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Github,
  KeyRound,
  Loader2,
  Mic,
  MicOff,
  PlayCircle,
  Send,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

const DIFF_COLORS: Record<number, string> = {
  1: "bg-peacock-100",
  2: "bg-bsky-200",
  3: "bg-haldi",
  4: "bg-rani-200",
};

/**
 * Automated GitHub AI Project Analysis & Adaptive Viva
 * ONE primary student action: "Start AI Viva Quiz"
 * Zero manual repo URLs, zero repo selection, zero language/quiz config controls.
 */
export default function ProjectsAnalysisPage() {
  const qc = useQueryClient();
  const [params] = useSearchParams();

  const [view, setView] = useState<"home" | "active" | "results">("home");
  const [session, setSession] = useState<any>(null);
  const [lastFeedback, setLastFeedback] = useState<any>(null);
  const [answerText, setAnswerText] = useState("");
  const [inputMode, setInputMode] = useState<"text" | "voice">("text");
  const [listening, setListening] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [oauthNotice, setOauthNotice] = useState("");
  const [showTokenSetup, setShowTokenSetup] = useState(false);
  const [devToken, setDevToken] = useState("");

  const { data: gh, isLoading } = useQuery<any>({
    queryKey: ["github-status"],
    queryFn: () => apiFetch("/api/github/status"),
  });
  const { data: history = [] } = useQuery<any[]>({
    queryKey: ["github-viva-history"],
    queryFn: () => apiFetch("/api/github/viva/history"),
  });

  useEffect(() => {
    const flag = params.get("github");
    if (flag === "connected") {
      setOauthNotice("GitHub authorized! Click Start AI Viva Quiz to automatically analyze all your repositories and begin.");
      qc.invalidateQueries({ queryKey: ["github-status"] });
    } else if (flag?.startsWith("error")) {
      setError("GitHub authorization could not be completed. Please try connecting again.");
    }
  }, [params, qc]);

  useEffect(() => {
    if (view !== "active") return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [view]);

  const handleConnectGitHub = async () => {
    setError(""); setOauthNotice(""); setBusy(true);
    try {
      const res = await apiFetch("/api/github/oauth/start");
      if (res.oauth_configured && res.authorize_url) {
        window.location.href = res.authorize_url;
      } else {
        setOauthNotice(res.setup_instructions || "GitHub OAuth credentials not configured in backend/.env yet.");
        setShowTokenSetup(true);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleTokenConnect = async () => {
    if (!devToken.trim()) return;
    setError(""); setOauthNotice(""); setBusy(true);
    try {
      await apiFetch("/api/github/connect-token", {
        method: "POST",
        body: JSON.stringify({ access_token: devToken.trim() }),
      });
      setDevToken("");
      setShowTokenSetup(false);
      qc.invalidateQueries({ queryKey: ["github-status"] });
      setOauthNotice("GitHub connected & all accessible repositories synchronized automatically!");
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    await apiFetch("/api/github/disconnect", { method: "POST" });
    qc.invalidateQueries({ queryKey: ["github-status"] });
    setSession(null);
    setView("home");
  };

  // THE SINGLE PRIMARY ACTION
  const handleStartVivaQuiz = async () => {
    setError(""); setOauthNotice(""); setLastFeedback(null); setBusy(true);
    try {
      const res = await apiFetch("/api/github/viva/start", { method: "POST" });
      setSession(res.session);
      setAnswerText("");
      setElapsed(0);
      setView("active");
      qc.invalidateQueries({ queryKey: ["github-status"] });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice input is unavailable in this browser; please type your answer.");
      return;
    }
    if (listening) { setListening(false); return; }
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.onresult = (ev: any) => {
      const tr = ev.results[0][0].transcript;
      setAnswerText((prev) => (prev + " " + tr).trim());
      setInputMode("voice");
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const submitAnswer = async () => {
    if (!session || !answerText.trim()) return;
    const questions = session.questions || [];
    const currentQ = questions[questions.length - 1];
    if (!currentQ) return;

    setBusy(true); setError("");
    try {
      const res = await apiFetch(`/api/github/viva/${session.id}/answer`, {
        method: "POST",
        body: JSON.stringify({ question_id: currentQ.id, answer_text: answerText, input_mode: inputMode }),
      });
      setLastFeedback(res.last_evaluation);
      setSession(res.session);
      setAnswerText("");
      setInputMode("text");
      if (res.completed) {
        setView("results");
        qc.invalidateQueries({ queryKey: ["github-viva-history"] });
        qc.invalidateQueries({ queryKey: ["student-dashboard"] });
        qc.invalidateQueries({ queryKey: ["student-skill-graph"] });
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const currentQuestion = session?.questions?.[session.questions.length - 1];
  const answeredCount = session?.answers?.length || 0;
  const totalQ = session?.total_questions || 6;
  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");

  const dimensionChart = Object.entries(session?.dimension_scores || {}).map(([k, v]) => ({
    dimension: k.replace(/_/g, " ").replace("understanding", "underst.").replace("technical ", "tech "),
    score: Number(v),
  }));
  const progressionChart = [...history]
    .filter((h) => h.status === "completed")
    .reverse()
    .map((h, i) => ({ run: `Viva #${i + 1}`, score: h.overall_score }));

  return (
    <PortalShell
      title="AI Project Analysis & Viva"
      subtitle="Automatic GitHub discovery across all accessible repositories → Groq code analysis → adaptive evidence-grounded technical viva"
    >
      <div className="space-y-6">
        {error && (
          <div className="rounded-xl border-[2.5px] border-ink bg-rani-200 px-4 py-3 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}
        {oauthNotice && (
          <div className="rounded-xl border-[2.5px] border-ink bg-haldi-100 px-4 py-3 text-xs font-semibold">
            {oauthNotice}
          </div>
        )}

        {/* --- MAIN OVERVIEW PAGE (Only ONE Primary Action: Start AI Viva Quiz) --- */}
        {view === "home" && (
          <div className="space-y-6">
            <div className="sb-card p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 place-items-center rounded-2xl border-[2.5px] border-ink bg-haldi shadow-sticker-sm">
                    <Github className="h-6 w-6 text-ink" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-base">
                        {isLoading ? "Checking GitHub…" : gh?.connected ? `Connected as @${gh.github_login}` : "GitHub Not Connected"}
                      </span>
                      <span className={`rounded-full border-2 border-ink px-2.5 py-0.5 text-[10px] font-bold uppercase ${gh?.connected ? "bg-peacock-200" : "bg-stone"}`}>
                        {gh?.connected ? "Authorized" : "Setup Required"}
                      </span>
                    </div>
                    <p className="text-xs text-ink/70 mt-0.5">
                      {gh?.connected
                        ? `Last synced: ${gh.last_sync ? new Date(gh.last_sync).toLocaleString() : "Ready for automatic sync"}`
                        : "Authorize GitHub once — all accessible public & private repositories are discovered automatically."}
                    </p>
                  </div>
                </div>

                {gh?.connected ? (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button onClick={handleStartVivaQuiz} disabled={busy} className="sb-btn-primary px-6 py-3 text-sm whitespace-nowrap">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlayCircle className="h-5 w-5" />}
                      {busy ? "Syncing Repos & Preparing Viva…" : "Start AI Viva Quiz"}
                    </button>
                    <button onClick={handleDisconnect} className="text-xs font-bold underline text-ink/60 hover:text-ink">
                      Disconnect
                    </button>
                  </div>
                ) : (
                  <button onClick={handleConnectGitHub} disabled={busy} className="sb-btn-primary px-6 py-3 text-sm whitespace-nowrap">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Github className="h-4 w-4" />}
                    Connect GitHub
                  </button>
                )}
              </div>

              {/* Optional Dev/Testing Token Setup (only when OAuth keys aren't set yet) */}
              {!gh?.connected && !gh?.oauth_configured && (
                <div className="rounded-2xl border-2 border-ink bg-stone p-4 space-y-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setShowTokenSetup((v) => !v)}
                    className="font-bold flex items-center gap-1.5 underline"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {showTokenSetup ? "Hide OAuth Setup / Token Option" : "GitHub OAuth App not configured yet? See setup or connect with a read-only token"}
                  </button>
                  {showTokenSetup && (
                    <div className="space-y-3 pt-1">
                      <p className="text-ink/75">
                        For full OAuth redirect flow, register a GitHub OAuth App with callback{" "}
                        <code className="rounded bg-haldi-200 px-1 font-mono">{gh?.oauth_redirect_uri}</code> and add{" "}
                        <code className="font-mono font-bold">GITHUB_CLIENT_ID</code> &amp; <code className="font-mono font-bold">GITHUB_CLIENT_SECRET</code> to <code>backend/.env</code>.
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="password"
                          className="sb-input flex-1 text-xs font-mono"
                          placeholder="Optional: paste read-only GitHub token (ghp_...) — encrypted server-side"
                          value={devToken}
                          onChange={(e) => setDevToken(e.target.value)}
                        />
                        <button onClick={handleTokenConnect} disabled={busy || !devToken.trim()} className="sb-btn-secondary text-xs whitespace-nowrap">
                          Authorize &amp; Sync
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Automatic Portfolio Metrics */}
              {gh?.connected && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-2xl border-2 border-ink bg-bsky-100 p-4">
                      <div className="text-xs font-bold text-ink/70">Repos Discovered</div>
                      <div className="text-2xl font-display font-black font-mono mt-1">{gh.discovered ?? 0}</div>
                    </div>
                    <div className="rounded-2xl border-2 border-ink bg-peacock-100 p-4">
                      <div className="text-xs font-bold text-ink/70">Successfully Analyzed</div>
                      <div className="text-2xl font-display font-black font-mono mt-1">{(gh.analyzed ?? 0) + (gh.cached ?? 0)}</div>
                      <div className="text-[10px] font-bold text-ink/60">({gh.cached ?? 0} cached · {gh.skipped ?? 0} skipped)</div>
                    </div>
                    <div className="rounded-2xl border-2 border-ink bg-rani-100 p-4">
                      <div className="text-xs font-bold text-ink/70">Unavailable</div>
                      <div className="text-2xl font-display font-black font-mono mt-1">{gh.unavailable ?? 0}</div>
                    </div>
                    <div className="rounded-2xl border-2 border-ink bg-haldi-200 p-4">
                      <div className="text-xs font-bold text-ink/70">Past Vivas Completed</div>
                      <div className="text-2xl font-display font-black font-mono mt-1">{history.filter((h) => h.status === "completed").length}</div>
                    </div>
                  </div>

                  {gh.ai_overview && (
                    <div className="rounded-2xl border-2 border-ink bg-stone p-4 space-y-1.5">
                      <div className="text-xs font-display font-bold flex items-center gap-1.5">
                        <Sparkles className="h-4 w-4" /> AI-Generated Technical Overview
                      </div>
                      <p className="text-sm font-medium text-ink/85">{gh.ai_overview}</p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-2">
                      <div className="font-bold uppercase tracking-wider text-ink/65">Detected Programming Languages</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(gh.languages || []).length > 0 ? gh.languages.map((l: string) => (
                          <span key={l} className="rounded-full border-2 border-ink bg-haldi-200 px-3 py-0.5 font-bold">{l}</span>
                        )) : <span className="text-ink/55">Click Start AI Viva Quiz to scan your repositories.</span>}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="font-bold uppercase tracking-wider text-ink/65">Detected Technologies &amp; Frameworks</div>
                      <div className="flex flex-wrap gap-1.5">
                        {(gh.technologies || []).length > 0 ? gh.technologies.map((t: string) => (
                          <span key={t} className="rounded-full border-2 border-ink bg-peacock-100 px-3 py-0.5 font-bold">{t}</span>
                        )) : <span className="text-ink/55">Detected automatically from inspected source code.</span>}
                      </div>
                    </div>
                  </div>

                  {(gh.errors || []).length > 0 && (
                    <div className="rounded-xl border-2 border-ink bg-rani-100 p-3 text-xs space-y-1">
                      <div className="font-bold">Access / Sync Notices (never hidden):</div>
                      {gh.errors.map((e: string, i: number) => <div key={i} className="font-mono text-[11px]">• {e}</div>)}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Score Progression History */}
            {progressionChart.length > 0 && (
              <div className="sb-card p-5 space-y-3">
                <h2 className="font-display font-bold text-sm flex items-center gap-2"><TrendingUp className="h-4 w-4" /> Viva Score Progression History</h2>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={progressionChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1B1446" opacity={0.15} />
                      <XAxis dataKey="run" tick={{ fontSize: 11, fill: "#1B1446" }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#1B1446" }} />
                      <Tooltip />
                      <Line type="monotone" dataKey="score" stroke="#FF3D8B" strokeWidth={3} dot={{ r: 5, fill: "#FFC21A", stroke: "#1B1446", strokeWidth: 2 }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- DURING ADAPTIVE VIVA (One Question at a Time) --- */}
        {view === "active" && currentQuestion && (
          <div className="space-y-5">
            <div className="sb-card p-4 flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
              <div className="flex items-center gap-3">
                <span className="font-display text-sm">Question {answeredCount + 1} of {totalQ}</span>
                <span className={`rounded-full border-2 border-ink px-3 py-0.5 uppercase ${DIFF_COLORS[currentQuestion.difficulty_level] || "bg-bsky-200"}`}>
                  {currentQuestion.difficulty_label}
                </span>
                <span className="rounded-full border-2 border-ink bg-stone px-2.5 py-0.5 font-mono text-[10px]">
                  {currentQuestion.repo_name} · {currentQuestion.file_path}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg border-2 border-ink bg-haldi-200 px-2.5 py-1 font-mono">
                <Clock className="h-3.5 w-3.5" /> {mm}:{ss}
              </span>
            </div>

            <div className="h-3 rounded-full border-2 border-ink bg-stone overflow-hidden">
              <div className="h-full bg-peacock transition-all" style={{ width: `${Math.round((answeredCount / totalQ) * 100)}%` }} />
            </div>

            <div className="sb-card p-6 space-y-4">
              <h2 className="font-display text-lg font-extrabold leading-snug">{currentQuestion.question}</h2>
              {currentQuestion.reason_generated && (
                <p className="text-xs font-medium text-ink/65">Why asked: {currentQuestion.reason_generated}</p>
              )}
              {currentQuestion.code_snippet && (
                <pre className="rounded-xl border-2 border-ink bg-ink p-4 text-[11px] font-mono text-haldi overflow-x-auto max-h-56">
                  {currentQuestion.code_snippet}
                </pre>
              )}

              <textarea
                className="sb-input h-32 text-sm"
                value={answerText}
                onChange={(e) => { setAnswerText(e.target.value); setInputMode("text"); }}
                placeholder="Explain your actual code implementation, reasoning, edge cases, or trade-offs…"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button type="button" onClick={toggleVoice} className="sb-btn-secondary text-xs">
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {listening ? "Listening… Click to stop" : "Voice Answer"}
                </button>
                <button onClick={submitAnswer} disabled={busy || !answerText.trim()} className="sb-btn-primary text-xs px-6">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Submit Answer
                </button>
              </div>
            </div>

            {lastFeedback && (
              <div className="sb-card p-5 space-y-2 text-xs bg-peacock-100">
                <div className="flex justify-between items-center font-display font-bold">
                  <span>Previous Answer Rubric Evaluation</span>
                  <span className="font-mono text-base">{lastFeedback.weighted_score}/100</span>
                </div>
                <p className="font-medium">{lastFeedback.expected_answer_explanation}</p>
                {lastFeedback.correct_concepts?.length > 0 && <div><b>Correct:</b> {lastFeedback.correct_concepts.join(", ")}</div>}
                {lastFeedback.missing_concepts?.length > 0 && <div><b>Missed:</b> {lastFeedback.missing_concepts.join(", ")}</div>}
              </div>
            )}
          </div>
        )}

        {/* --- AFTER VIVA RESULTS & PERSONALIZED RECOMMENDATIONS --- */}
        {view === "results" && session && (
          <div className="space-y-6">
            <div className="sb-card p-6 bg-haldi-200 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-bold uppercase flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /> AI Project Viva Complete</div>
                <h2 className="font-display text-2xl font-black mt-1">{session.understanding_report?.verdict}</h2>
                {session.previous_score !== null && session.previous_score !== undefined && (
                  <p className="text-xs font-bold mt-1">
                    Previous: {session.previous_score}/100 → Latest: {session.overall_score}/100 ({session.improvement_pct >= 0 ? "+" : ""}{session.improvement_pct}%)
                  </p>
                )}
              </div>
              <div className="text-right">
                <div className="text-xs font-bold uppercase">Overall Score</div>
                <div className="font-display text-5xl font-black font-mono">{session.overall_score}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="sb-card p-5 space-y-3">
                <h3 className="font-display font-bold text-sm">6-Dimension Rubric Breakdown</h3>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dimensionChart}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1B1446" opacity={0.15} />
                      <XAxis dataKey="dimension" tick={{ fontSize: 10, fill: "#1B1446" }} interval={0} angle={-15} textAnchor="end" height={50} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "#1B1446" }} />
                      <Tooltip />
                      <Bar dataKey="score" fill="#00A396" stroke="#1B1446" strokeWidth={2} radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="sb-card p-5 space-y-3 text-xs">
                <h3 className="font-display font-bold text-sm">Personalized Improvement Plan</h3>
                <div><b>Concepts to Study:</b> {(session.recommendations?.concepts_to_study || []).join(" · ")}</div>
                <div><b>Repository Improvements:</b> {(session.recommendations?.repo_improvements || []).join(" · ")}</div>
                <div><b>Practice Exercises:</b> {(session.recommendations?.practice_exercises || []).join(" · ")}</div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(session.recommendations?.free_resources || []).map((r: any) => (
                    <a key={r.url} href={r.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border-2 border-ink bg-bsky-100 px-2.5 py-1 font-bold">
                      {r.title} <ExternalLink className="h-3 w-3" />
                    </a>
                  ))}
                </div>
              </div>
            </div>

            <div className="sb-card p-5 space-y-3">
              <h3 className="font-display font-bold text-sm">Answer-by-Answer Evidence Review</h3>
              {(session.answers || []).map((a: any, i: number) => (
                <div key={i} className="rounded-xl border-2 border-ink bg-stone p-4 text-xs space-y-1.5">
                  <div className="flex flex-wrap justify-between gap-2 font-bold">
                    <span>Q{i + 1} ({a.difficulty_label}) · {a.repo_name}/{a.file_path}</span>
                    <span className="font-mono">{a.weighted_score}/100</span>
                  </div>
                  <p className="font-semibold">{a.question}</p>
                  <p className="text-ink/75">{a.expected_answer_explanation}</p>
                </div>
              ))}
            </div>

            <button onClick={() => setView("home")} className="sb-btn-secondary text-xs">Back to Overview</button>
          </div>
        )}
      </div>
    </PortalShell>
  );
}

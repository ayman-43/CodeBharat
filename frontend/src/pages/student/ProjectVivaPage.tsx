import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Mic, MicOff, Send, ShieldCheck } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function ProjectVivaPage() {
  const [params] = useSearchParams();
  const reportId = params.get("report");
  const [session, setSession] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [listeningFor, setListeningFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/api/analysis/vivas").then(setHistory).catch(() => {});
  }, []);

  const startViva = async () => {
    setBusy(true); setError("");
    try {
      const res = await apiFetch("/api/analysis/viva/start", {
        method: "POST",
        body: JSON.stringify({ report_id: reportId || undefined }),
      });
      setSession(res);
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  const toggleVoice = (qid: string) => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setError("Voice input is not supported in this browser; please type your technical explanation.");
      return;
    }
    if (listeningFor) {
      setListeningFor(null);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (ev: any) => {
      const transcript = ev.results[0][0].transcript;
      setDrafts((d) => ({ ...d, [qid]: ((d[qid] || "") + " " + transcript).trim() }));
      setListeningFor(null);
    };
    rec.onerror = () => {
      setError("Microphone permission denied or unavailable. Continue using text input.");
      setListeningFor(null);
    };
    rec.onend = () => setListeningFor(null);
    setListeningFor(qid);
    rec.start();
  };

  const submitAnswer = async (qid: string, inputMode: string) => {
    if (!session || !(drafts[qid] || "").trim()) return;
    setBusy(true); setError("");
    try {
      const res = await apiFetch(`/api/analysis/viva/${session.id}/answer`, {
        method: "POST",
        body: JSON.stringify({ question_id: qid, answer_text: drafts[qid], input_mode: inputMode }),
      });
      setSession(res);
      apiFetch("/api/analysis/vivas").then(setHistory).catch(() => {});
    } catch (e: any) { setError(e.message); }
    finally { setBusy(false); }
  };

  return (
    <PortalShell title="AI Project Defence & Technical Viva" subtitle="Questions grounded in your inspected repository source files. Technical accuracy is scored independently of accent or phrasing.">
      <div className="space-y-6">
        <div className="sb-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <b>Fairness Guarantee:</b> Technical correctness and communication clarity are scored separately. Regional accents and non-native English phrasing are never penalized.
            </div>
          </div>
          <button onClick={startViva} disabled={busy} className="sb-btn-primary text-xs">
            <Mic className="h-4 w-4" /> Start New Project Viva
          </button>
        </div>

        {error && <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-400">{error}</div>}

        {session ? (
          <div className="space-y-4">
            <div className="sb-card p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500 uppercase">Active Defence Session</div>
                <h2 className="text-lg font-bold">{session.project_name}</h2>
              </div>
              <div className="flex gap-4 text-center">
                <div>
                  <div className="text-[11px] text-slate-500">Technical Score</div>
                  <div className="text-xl font-extrabold font-mono text-emerald-500">{session.technical_score}/100</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Clarity Score</div>
                  <div className="text-xl font-extrabold font-mono text-cyan-500">{session.clarity_score}/100</div>
                </div>
              </div>
            </div>

            {session.status === "completed" && session.understanding_report?.verdict && (
              <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-5 space-y-1">
                <div className="flex items-center gap-2 font-bold text-emerald-500"><CheckCircle2 className="h-5 w-5" /> Project Understanding Report Complete</div>
                <div className="text-sm font-semibold">{session.understanding_report.verdict}</div>
                <div className="text-xs text-slate-500 dark:text-slate-300">{session.understanding_report.fairness_statement}</div>
              </div>
            )}

            {(session.questions || []).map((q: any, idx: number) => {
              const ans = (session.answers || []).find((a: any) => a.question_id === q.id);
              return (
                <div key={q.id} className="sb-card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-indigo-500 dark:text-cyan-400">Question {idx + 1} · {q.type}</span>
                    <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-mono">{q.context_ref}</span>
                  </div>
                  <p className="text-sm font-medium">{q.question}</p>

                  {!ans ? (
                    <div className="space-y-2">
                      <textarea
                        className="sb-input h-24 text-sm"
                        placeholder="Explain your implementation decision, edge cases, and trade-offs…"
                        value={drafts[q.id] || ""}
                        onChange={(e) => setDrafts((d) => ({ ...d, [q.id]: e.target.value }))}
                      />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => toggleVoice(q.id)} className="sb-btn-secondary text-xs">
                          {listeningFor === q.id ? <MicOff className="h-4 w-4 text-rose-500" /> : <Mic className="h-4 w-4" />}
                          {listeningFor === q.id ? "Listening…" : "Speak Answer"}
                        </button>
                        <button type="button" disabled={busy || !(drafts[q.id] || "").trim()} onClick={() => submitAnswer(q.id, listeningFor ? "voice" : "text")} className="sb-btn-primary text-xs">
                          <Send className="h-4 w-4" /> Submit & Evaluate
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 text-xs">
                      <div className="flex flex-wrap gap-3 font-mono font-bold">
                        <span className="text-emerald-500">Technical: {ans.technical_score}/100</span>
                        <span className="text-cyan-500">Clarity: {ans.clarity_score}/100</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">{ans.feedback}</p>
                      {ans.followup_question && (
                        <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2.5 text-indigo-600 dark:text-indigo-300">
                          <b>AI Follow-Up:</b> {ans.followup_question}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="sb-card p-6 space-y-3">
            <h3 className="font-bold text-sm">Past Viva Sessions ({history.length})</h3>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500">Click &ldquo;Start New Project Viva&rdquo; to defend your most recently analyzed repository.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {history.map((h) => (
                  <button key={h.id} onClick={() => setSession(h)} className="text-left rounded-xl border border-slate-200 dark:border-slate-800 p-4 hover:border-indigo-500">
                    <div className="font-semibold text-sm">{h.project_name}</div>
                    <div className="text-xs text-slate-500 font-mono mt-1">Tech: {h.technical_score} · Clarity: {h.clarity_score} · {h.status}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </PortalShell>
  );
}

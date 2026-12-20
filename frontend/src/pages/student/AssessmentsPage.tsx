import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ClipboardCheck, Flag, Globe, Mic } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function AssessmentsPage() {
  const qc = useQueryClient();
  const [lang, setLang] = useState("en");
  const [domain, setDomain] = useState("data-science");
  const [active, setActive] = useState<any>(null);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [lastEval, setLastEval] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [appealReason, setAppealReason] = useState("");
  const [appealMsg, setAppealMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: history = [] } = useQuery<any[]>({
    queryKey: ["assessment-history"],
    queryFn: () => apiFetch("/api/assessments/history/me"),
  });

  const start = async () => {
    setBusy(true); setSummary(null); setLastEval(null);
    try {
      const res = await apiFetch("/api/assessments/start", {
        method: "POST",
        body: JSON.stringify({ domain_slug: domain, target_skills: ["python", "sql", "machine-learning", "statistics", "pandas"], language: lang }),
      });
      setActive(res);
      setSelectedOpt(null);
      setAnswerText("");
    } finally { setBusy(false); }
  };

  const autosave = (text: string, opt: number | null) => {
    if (!active?.current_question) return;
    apiFetch(`/api/assessments/${active.assessment_id}/autosave`, {
      method: "POST",
      body: JSON.stringify({ question_id: active.current_question.id, draft_text: text, selected_option: opt }),
    }).catch(() => {});
  };

  const submitAnswer = async () => {
    if (!active?.current_question) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/assessments/${active.assessment_id}/answer`, {
        method: "POST",
        body: JSON.stringify({
          question_id: active.current_question.id,
          selected_option: selectedOpt,
          answer_text: answerText,
          input_mode: "text",
        }),
      });
      setLastEval(res.last_evaluation);
      if (res.completed) {
        setSummary(res.summary);
        setActive(null);
        qc.invalidateQueries({ queryKey: ["assessment-history"] });
        qc.invalidateQueries({ queryKey: ["student-dashboard"] });
      } else {
        setActive({
          ...active,
          current_difficulty: res.new_difficulty,
          answered_count: res.answered_count,
          current_question: res.next_question,
        });
        setSelectedOpt(null);
        setAnswerText("");
      }
    } finally { setBusy(false); }
  };

  const submitAppeal = async (sourceId: string) => {
    if (!appealReason.trim()) return;
    await apiFetch("/api/assessments/appeals", {
      method: "POST",
      body: JSON.stringify({ source_type: "assessment", source_id: sourceId, reason: appealReason }),
    });
    setAppealMsg("Appeal submitted for human administrator review.");
    setAppealReason("");
  };

  return (
    <PortalShell title="Adaptive Multilingual Assessments" subtitle="Difficulty adapts dynamically to your answers. Supports English, Hindi (हिन्दी), and Kannada (ಕನ್ನಡ) with autosave.">
      <div className="space-y-6">
        {!active && (
          <div className="sb-card p-6 flex flex-wrap items-end gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-500 flex items-center gap-1"><Globe className="h-3.5 w-3.5" /> Assessment Language</label>
              <select className="sb-input mt-1 w-44" value={lang} onChange={(e) => setLang(e.target.value)}>
                <option value="en">English (en-IN)</option>
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="kn">ಕನ್ನಡ (Kannada)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500">Domain Track</label>
              <select className="sb-input mt-1 w-52" value={domain} onChange={(e) => setDomain(e.target.value)}>
                <option value="data-science">Data Science</option>
                <option value="backend-development">Backend Development</option>
                <option value="cybersecurity">Cybersecurity</option>
              </select>
            </div>
            <button onClick={start} disabled={busy} className="sb-btn-primary">
              <ClipboardCheck className="h-4 w-4" /> Start Adaptive Assessment (5 Items)
            </button>
          </div>
        )}

        {lastEval && (
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs flex flex-wrap justify-between gap-2">
            <span><b>Previous Item Feedback:</b> {lastEval.notes}</span>
            <span className="font-mono font-bold text-cyan-500">Tech: {lastEval.technical_score}/100 · Clarity: {lastEval.clarity_score}/100</span>
          </div>
        )}

        {active?.current_question && (
          <div className="sb-card p-6 space-y-4">
            <div className="flex flex-wrap justify-between items-center gap-2 text-xs">
              <span className="font-bold text-indigo-500 dark:text-cyan-400">
                Item {active.answered_count + 1} of {active.max_questions} · {active.current_question.skill_slug.toUpperCase()} ({active.current_question.question_format})
              </span>
              <span className="rounded-full bg-indigo-500/15 px-3 py-0.5 font-mono font-bold text-indigo-400">
                Adaptive Difficulty: {active.current_difficulty}/3 ({active.current_question.difficulty_label})
              </span>
            </div>

            <p className="text-base font-semibold leading-relaxed">{active.current_question.prompt}</p>
            {active.current_question.hint && <p className="text-xs text-slate-500 italic">Hint: {active.current_question.hint}</p>}

            {active.current_question.options?.length > 0 ? (
              <div className="space-y-2">
                {active.current_question.options.map((opt: string, i: number) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => { setSelectedOpt(i); autosave(answerText, i); }}
                    className={`w-full text-left rounded-xl border px-4 py-3 text-sm transition ${selectedOpt === i ? "border-indigo-500 bg-indigo-500/15 font-semibold" : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/40"}`}
                  >
                    <span className="font-mono text-xs mr-2 opacity-60">{String.fromCharCode(65 + i)}.</span>{opt}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-amber-500"><Mic className="h-4 w-4" /> Open-ended practical explanation — type your reasoning clearly.</div>
            )}

            <textarea
              className="sb-input h-20 text-xs"
              placeholder="Optional: explain your reasoning (improves confidence & evidence detail)…"
              value={answerText}
              onChange={(e) => { setAnswerText(e.target.value); autosave(e.target.value, selectedOpt); }}
            />

            <div className="flex justify-between items-center">
              <span className="text-[11px] text-slate-500">Drafts autosaved automatically for low-bandwidth resilience.</span>
              <button onClick={submitAnswer} disabled={busy || (active.current_question.options?.length > 0 && selectedOpt === null)} className="sb-btn-primary text-xs">
                Submit Answer & Adapt Next
              </button>
            </div>
          </div>
        )}

        {summary && (
          <div className="sb-card p-6 border-emerald-500/40 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-500 font-bold text-lg">
                <CheckCircle2 className="h-6 w-6" /> Assessment Completed & Skill Profile Updated
              </div>
              <span className="text-3xl font-extrabold font-mono text-emerald-500">{summary.overall_score}/100</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {Object.entries(summary.explanation || {}).map(([sk, ex]: any) => (
                <div key={sk} className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3.5 text-xs space-y-1">
                  <div className="flex justify-between font-bold">
                    <span className="capitalize">{sk.replace(/-/g, " ")}</span>
                    <span className="font-mono text-emerald-500">{ex.score}/100</span>
                  </div>
                  <div className="text-slate-500">Avg diff: {ex.avg_difficulty}/3 · Conf: {Math.round(ex.confidence * 100)}%</div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="sb-card p-5 space-y-3">
          <h2 className="font-bold text-sm">Assessment History & Fairness Appeal</h2>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">Complete your first adaptive assessment above to record evidence-backed scores.</p>
          ) : (
            <div className="space-y-2.5">
              {history.map((h) => (
                <div key={h.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap justify-between items-center gap-3 text-xs">
                  <div>
                    <div className="font-bold capitalize">{h.domain_slug.replace(/-/g, " ")} · {h.language.toUpperCase()}</div>
                    <div className="text-slate-500">{h.status} · {Object.entries(h.skill_scores || {}).map(([k, v]) => `${k}: ${v}`).join(" | ")}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-emerald-500 text-sm">{h.overall_score}/100</span>
                    <button onClick={() => setAppealReason(`Requesting human review of assessment ${h.id}`)} className="text-amber-500 hover:underline flex items-center gap-1">
                      <Flag className="h-3.5 w-3.5" /> Appeal
                    </button>
                  </div>
                </div>
              ))}
              {appealReason && (
                <div className="pt-2 flex gap-2">
                  <input className="sb-input text-xs flex-1" value={appealReason} onChange={(e) => setAppealReason(e.target.value)} />
                  <button onClick={() => submitAppeal(history[0].id)} className="sb-btn-secondary text-xs">Submit Appeal</button>
                </div>
              )}
              {appealMsg && <p className="text-xs text-emerald-500">{appealMsg}</p>}
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}

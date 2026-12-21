import { useState } from "react";
import { Bot, Lock, Send, ShieldCheck } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

const SUGGESTED = [
  "Which skills am I missing for a Data Scientist role?",
  "Analyze my GitHub projects and tell me what to improve.",
  "What should I learn this week based on my roadmap?",
  "Am I ready to apply for the Junior Data Scientist role?",
];

export default function RagAssistantPage() {
  const [messages, setMessages] = useState<any[]>([]);
  const [convId, setConvId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (text?: string) => {
    const q = (text ?? input).trim();
    if (!q) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: q }]);
    setBusy(true);
    try {
      const res = await apiFetch("/api/rag/chat", {
        method: "POST",
        body: JSON.stringify({ question: q, conversation_id: convId }),
      });
      setConvId(res.conversation_id);
      setMessages((m) => [...m, { role: "assistant", content: res.answer, citations: res.citations, provider: res.provider_used, security_note: res.security_note }]);
    } catch (e: any) {
      setMessages((m) => [...m, { role: "assistant", content: `Error: ${e.message}` }]);
    } finally { setBusy(false); }
  };

  return (
    <PortalShell title="RAG Career Assistant" subtitle="Access-controlled retrieval strictly scoped to your private records + public job market benchmarks">
      <div className="sb-card flex flex-col h-[calc(100vh-170px)] min-h-[500px] overflow-hidden">
        <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="flex items-center gap-1.5 text-emerald-500 font-semibold"><Lock className="h-3.5 w-3.5" /> Private ACL Isolation Active</span>
          <span className="flex items-center gap-1.5 text-slate-500"><ShieldCheck className="h-3.5 w-3.5" /> Provenance tagged: Verified Evidence vs Student Claim vs Market</span>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 && (
            <div className="max-w-xl mx-auto text-center py-8 space-y-4">
              <div className="mx-auto h-12 w-12 rounded-2xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
                <Bot className="h-6 w-6" />
              </div>
              <h2 className="font-bold text-lg">Ask About Your Verified Career Evidence</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
                {SUGGESTED.map((s) => (
                  <button key={s} onClick={() => send(s)} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs hover:border-indigo-500 transition">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-2xl rounded-2xl px-4 py-3 text-sm space-y-2 ${m.role === "user" ? "bg-indigo-600 text-white" : "bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100"}`}>
                <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">{m.content}</div>
                {m.security_note && <div className="text-[11px] text-amber-400 font-semibold">⚠ {m.security_note}</div>}
                {m.citations?.length > 0 && (
                  <div className="border-t border-slate-300/40 dark:border-slate-700 pt-2 flex flex-wrap gap-1.5">
                    {m.citations.map((c: any, ci: number) => (
                      <span key={ci} className="rounded-md bg-white/60 dark:bg-slate-900/70 px-2 py-0.5 text-[10px] font-mono">
                        [{c.provenance}] {c.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {busy && <div className="text-xs text-slate-500">Retrieving authorized records…</div>}
        </div>

        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="border-t border-slate-200 dark:border-slate-800 p-3 flex gap-2">
          <input className="sb-input flex-1 text-sm" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about your skills, gaps, repos, roadmap, or job readiness…" />
          <button type="submit" disabled={busy || !input.trim()} className="sb-btn-primary px-4">
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </PortalShell>
  );
}

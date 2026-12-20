import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ServerCog } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function AdminConfigPage() {
  const { data: status } = useQuery<any>({ queryKey: ["sys-status"], queryFn: () => apiFetch("/api/admin/system-status") });
  const { data: cfg } = useQuery<any>({ queryKey: ["admin-cfg"], queryFn: () => apiFetch("/api/admin/config") });

  return (
    <PortalShell title="System Integrations & Fairness Configuration" subtitle="Live backend diagnostic status, honest fallback indicators, and 15 assessment categories">
      <div className="space-y-6">
        {status && (
          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold text-sm flex items-center gap-2"><ServerCog className="h-4 w-4 text-cyan-500" /> Live Integration Diagnostics</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">LLM Engine</div>
                <div className="font-mono font-bold mt-1">{status.llm_provider}</div>
              </div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">Database Backend</div>
                <div className="font-mono font-bold mt-1">{status.database_dialect}</div>
              </div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">Credential Issuer DID</div>
                <div className="font-mono font-bold mt-1 truncate">{status.credential_issuer_did}</div>
              </div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">GitHub API Token</div>
                <div className="font-mono font-bold mt-1">{status.github_token_configured ? "Configured" : "Unauthenticated (public only)"}</div>
              </div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">Code Sandbox Backend</div>
                <div className="font-mono font-bold mt-1">{status.sandbox?.backend}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">Py: {String(status.sandbox?.python)} · C: {String(status.sandbox?.c)} · Java: {String(status.sandbox?.java)}</div>
              </div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">Tavily Live Job API</div>
                <div className="font-mono font-bold mt-1">{status.tavily_configured ? "Connected (Live)" : "Not configured"}</div>
              </div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">YouTube Data API v3</div>
                <div className="font-mono font-bold mt-1">{status.youtube_configured ? "Connected (Live)" : "Not configured"}</div>
              </div>
              <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                <div className="text-slate-500">Supabase Cloud</div>
                <div className="font-mono font-bold mt-1">{status.supabase_configured ? "Auth/URL Configured" : "Local SQLite Mode"}</div>
              </div>
            </div>
            {status.db_fallback_reason && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-600 dark:text-amber-300">
                <b>Database Fallback Notice:</b> {status.db_fallback_reason}
              </div>
            )}
            <p className="text-[11px] text-slate-500">{status.sandbox?.isolation_note}</p>
          </div>
        )}

        {cfg && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="sb-card p-5 space-y-3">
              <h2 className="font-bold text-sm">Active Fairness & Matching Policies</h2>
              <pre className="rounded-xl bg-slate-950 text-emerald-300 p-4 text-[11px] font-mono overflow-x-auto">
                {JSON.stringify(cfg.configs, null, 2)}
              </pre>
            </div>
            <div className="sb-card p-5 space-y-3">
              <h2 className="font-bold text-sm">Configured Assessment Categories ({cfg.assessment_categories.length})</h2>
              <div className="flex flex-wrap gap-2">
                {cfg.assessment_categories.map((c: any) => (
                  <span key={c.slug} className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 border border-indigo-500/25 px-3 py-1 text-xs text-indigo-400">
                    <CheckCircle2 className="h-3 w-3" /> {c.name}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalShell>
  );
}

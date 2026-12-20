import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";
import { cn, statusColor } from "../../lib/utils";

export default function AdminAuditPage() {
  const qc = useQueryClient();
  const { data: logs = [] } = useQuery<any[]>({ queryKey: ["admin-logs"], queryFn: () => apiFetch("/api/admin/audit-logs") });
  const { data: appeals = [] } = useQuery<any[]>({ queryKey: ["admin-appeals"], queryFn: () => apiFetch("/api/admin/appeals") });

  const resolveAppeal = async (id: string, status: string) => {
    await apiFetch(`/api/admin/appeals/${id}`, { method: "PATCH", body: JSON.stringify({ status, admin_notes: "Reviewed by institution administrator." }) });
    qc.invalidateQueries({ queryKey: ["admin-appeals"] });
  };

  return (
    <PortalShell title="Fairness Appeals & Security Audit Logs" subtitle="Human review queue for contested scores plus security/prompt-injection/credential logs">
      <div className="space-y-6">
        <div className="sb-card p-5 space-y-3">
          <h2 className="font-bold text-sm">Student Score Appeals ({appeals.length})</h2>
          {appeals.length === 0 ? <p className="text-xs text-slate-500">No appeals pending.</p> : appeals.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <div className="font-bold">{a.student_name} — {a.source_type} ({a.status})</div>
                <div className="text-slate-500 mt-0.5">{a.reason}</div>
              </div>
              {a.status === "pending" && (
                <div className="flex gap-2">
                  <button onClick={() => resolveAppeal(a.id, "reviewed")} className="sb-btn-secondary py-1 text-[11px]">Mark Reviewed</button>
                  <button onClick={() => resolveAppeal(a.id, "adjusted")} className="sb-btn-primary py-1 text-[11px]">Approve Adjustment</button>
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="sb-card p-5 space-y-3">
          <h2 className="font-bold text-sm">Platform Audit Log ({logs.length} recent events)</h2>
          <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
            {logs.map((l) => (
              <div key={l.id} className="rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2 flex flex-wrap justify-between items-center gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className={cn("rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase", statusColor(l.severity))}>{l.severity}</span>
                  <span className="font-mono font-semibold">{l.action}</span>
                  <span className="text-slate-500">({l.actor_role})</span>
                </div>
                <span className="text-[11px] font-mono text-slate-500">{l.created_at.slice(0, 19).replace("T", " ")}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PortalShell>
  );
}

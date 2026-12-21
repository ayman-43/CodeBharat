import { useQuery } from "@tanstack/react-query";
import { Award, Briefcase, Building2, ShieldAlert, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function AdminDashboard() {
  const { data } = useQuery<any>({ queryKey: ["admin-dashboard"], queryFn: () => apiFetch("/api/admin/dashboard") });
  if (!data) return <PortalShell title="Institution Analytics"><div className="sb-card p-6 text-sm text-slate-500">Loading cohort analytics…</div></PortalShell>;
  const m = data.metrics;

  return (
    <PortalShell title="Institutional Analytics & Placement Intelligence" subtitle="Privacy-conscious aggregated cohort readiness, skill-gap trends & platform engagement">
      <div className="space-y-6">
        <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 px-4 py-2 text-xs text-slate-600 dark:text-slate-300">{data.privacy_notice}</div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            { label: "Students", val: m.total_students, icon: Users },
            { label: "Companies", val: m.total_companies, icon: Building2 },
            { label: "Open Roles", val: m.open_jobs, icon: Briefcase },
            { label: "Passports Issued", val: m.credentials_issued, icon: Award },
            { label: "Pending Appeals", val: m.pending_appeals, icon: ShieldAlert },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <div key={k.label} className="sb-card p-4 space-y-1">
                <div className="flex justify-between text-xs text-slate-500"><span>{k.label}</span><Icon className="h-4 w-4 text-indigo-400" /></div>
                <div className="text-2xl font-extrabold font-mono">{k.val}</div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold text-sm">Department-wise Avg Placement Readiness (%)</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.department_readiness}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                  <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="avg_readiness" fill="#10b981" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold text-sm">Cohort Skill-Gap Trends (Lowest Avg First)</h2>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.skill_gap_trends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
                  <XAxis dataKey="skill" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="avg_score" fill="#6366f1" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold text-sm">Project Quality Distribution</h2>
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              {data.project_quality_distribution.map((b: any) => (
                <div key={b.bucket} className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-3">
                  <div className="text-slate-500">{b.bucket}</div>
                  <div className="text-xl font-bold font-mono text-cyan-500 mt-1">{b.count}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="sb-card p-5 space-y-3">
            <h2 className="font-bold text-sm">Domain Distribution</h2>
            <div className="space-y-2 text-xs">
              {data.domain_distribution.map((d: any) => (
                <div key={d.domain} className="flex justify-between rounded-lg bg-slate-50 dark:bg-slate-800/50 px-3 py-2">
                  <span className="capitalize">{d.domain.replace(/-/g, " ")}</span>
                  <span className="font-mono font-bold">{d.count} learner(s)</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </PortalShell>
  );
}

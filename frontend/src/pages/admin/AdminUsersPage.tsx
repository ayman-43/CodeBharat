import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function AdminUsersPage() {
  const qc = useQueryClient();
  const { data: users = [] } = useQuery<any[]>({ queryKey: ["admin-users"], queryFn: () => apiFetch("/api/admin/users") });

  const toggle = async (id: string, curr: boolean) => {
    await apiFetch(`/api/admin/users/${id}/status`, { method: "PATCH", body: JSON.stringify({ is_active: !curr }) });
    qc.invalidateQueries({ queryKey: ["admin-users"] });
  };

  return (
    <PortalShell title="Manage Students, Companies & Admins" subtitle="Role-based user administration and account access status">
      <div className="sb-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-slate-200/60 dark:border-slate-800/60">
                <td className="px-4 py-3 font-semibold">{u.full_name}</td>
                <td className="px-4 py-3 font-mono text-slate-500">{u.email}</td>
                <td className="px-4 py-3 uppercase font-bold text-indigo-400">{u.role}</td>
                <td className="px-4 py-3">{u.is_active ? <span className="text-emerald-500 font-semibold">Active</span> : <span className="text-rose-500 font-semibold">Disabled</span>}</td>
                <td className="px-4 py-3 text-right">
                  {u.role !== "admin" && (
                    <button onClick={() => toggle(u.id, u.is_active)} className="sb-btn-secondary py-1 text-[11px]">
                      {u.is_active ? "Disable" : "Activate"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PortalShell>
  );
}

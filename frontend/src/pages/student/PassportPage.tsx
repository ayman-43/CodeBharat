import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Award, Download, ExternalLink, ShieldCheck } from "lucide-react";
import { PortalShell } from "../../components/layout/PortalShell";
import { apiFetch } from "../../lib/api";

export default function PassportPage() {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const { data: creds = [] } = useQuery<any[]>({ queryKey: ["my-creds"], queryFn: () => apiFetch("/api/credentials/my") });

  const issue = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/credentials/issue", { method: "POST", body: JSON.stringify({ title: "SkillBridge Verified Skill Passport" }) });
      qc.invalidateQueries({ queryKey: ["my-creds"] });
    } finally { setBusy(false); }
  };

  const downloadJson = (c: any) => {
    const blob = new Blob([JSON.stringify({ payload_json: c.payload_json, sha256_hash: c.sha256_hash, ed25519_signature: c.ed25519_signature, public_key_b64: c.public_key_b64 }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${c.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <PortalShell title="Verified Digital Skill Passport" subtitle="W3C Verifiable Credentials & Open Badges 3.0 compatible — signed with Ed25519 + SHA-256 content hash">
      <div className="space-y-6">
        <div className="sb-card p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2 font-bold text-emerald-500"><ShieldCheck className="h-4 w-4" /> Cryptographic Issuer Signing</div>
            <p className="text-slate-500">Issue a fresh snapshot signed by our Ed25519 issuer key. Anyone scanning the QR can verify authenticity, integrity, and revocation status.</p>
          </div>
          <button onClick={issue} disabled={busy} className="sb-btn-primary text-xs">
            <Award className="h-4 w-4" /> {busy ? "Signing…" : "Issue New Skill Passport"}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {creds.map((c) => (
            <div key={c.id} className="sb-card p-6 space-y-4 border-emerald-500/30">
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${c.status === "active" ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"}`}>
                    {c.status}
                  </span>
                  <h2 className="font-bold text-lg">{c.title}</h2>
                  <div className="text-[11px] font-mono text-slate-500">ID: {c.id}</div>
                  <div className="text-[11px] text-slate-500">Issuer: {c.issuer_did}</div>
                </div>
                <img
                  src={`/api/credentials/${c.id}/qr`}
                  alt="Credential Verification QR Code"
                  className="h-24 w-24 rounded-xl border border-slate-300 bg-white p-1 shrink-0"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-2.5">
                  <div className="text-[10px] text-slate-500">Verified Skills</div>
                  <div className="font-bold font-mono">{(c.payload_json?.credentialSubject?.verifiedSkills || []).length}</div>
                </div>
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-2.5">
                  <div className="text-[10px] text-slate-500">Job Readiness</div>
                  <div className="font-bold font-mono text-emerald-500">{c.payload_json?.credentialSubject?.jobReadinessScore || 0}%</div>
                </div>
              </div>

              <div className="space-y-1 text-[10px] font-mono text-slate-500 break-all">
                <div><b>SHA-256:</b> {c.sha256_hash}</div>
                <div><b>Ed25519:</b> {c.ed25519_signature.slice(0, 64)}…</div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link to={`/verify/${c.id}`} className="sb-btn-primary text-xs py-1.5">
                  <ExternalLink className="h-3.5 w-3.5" /> Open Public Verifier & Tamper Test
                </Link>
                <button onClick={() => downloadJson(c)} className="sb-btn-secondary text-xs py-1.5">
                  <Download className="h-3.5 w-3.5" /> Export JSON VC
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </PortalShell>
  );
}

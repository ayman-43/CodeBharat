import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CheckCircle2, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { BrandLogo } from "../components/layout/BrandLogo";
import { apiFetch } from "../lib/api";

export default function PublicVerifyPage() {
  const { credId } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [tamperInput, setTamperInput] = useState("");
  const [tamperResult, setTamperResult] = useState<any>(null);

  useEffect(() => {
    if (!credId || credId === "demo") return;
    apiFetch(`/api/credentials/verify/${credId}`)
      .then((res) => {
        setData(res);
        setTamperInput(JSON.stringify(res.payload_json, null, 2));
      })
      .catch((e) => setError(e.message));
  }, [credId]);

  const handleTamperCheck = async () => {
    if (!data) return;
    try {
      const parsed = JSON.parse(tamperInput);
      const res = await apiFetch("/api/credentials/verify/payload", {
        method: "POST",
        body: JSON.stringify({
          payload_json: parsed,
          ed25519_signature: data.ed25519_signature,
          public_key_b64: data.public_key_b64,
        }),
      });
      setTamperResult(res);
    } catch {
      setTamperResult({ valid: false, explanation: "Invalid JSON payload." });
    }
  };

  return (
    <div className="min-h-screen graph-paper text-ink p-5">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/"><BrandLogo /></Link>
          <Link to="/auth" className="sb-btn-secondary text-xs">Portal Login</Link>
        </div>

        <div className="sb-card p-6 space-y-4">
          <div className="flex items-center gap-2 text-indigo-500 dark:text-cyan-400 text-xs font-semibold uppercase tracking-wider">
            <ShieldCheck className="h-4 w-4" /> Public Employer Credential Verification
          </div>
          <h1 className="text-2xl font-bold">W3C Verifiable Skill Passport Inspector</h1>

          {credId === "demo" && !data && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 text-sm">
              Sign in as Student (`ananya@demo.skillbridge.ai`) and open <b>Skill Passport</b> to generate a live QR link to your Ed25519-signed credential!
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-400 flex items-center gap-2">
              <XCircle className="h-5 w-5" /> {error}
            </div>
          )}

          {data && (
            <>
              <div className={`rounded-2xl border p-4 flex items-center gap-3 ${data.valid ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300"}`}>
                {data.valid ? <CheckCircle2 className="h-7 w-7 shrink-0" /> : <ShieldAlert className="h-7 w-7 shrink-0" />}
                <div>
                  <div className="font-bold text-base">
                    {data.valid ? "VERIFIED — Authentic Ed25519 Signature & Integrity Confirmed" : "INVALID / REVOKED CREDENTIAL"}
                  </div>
                  <div className="text-xs opacity-90">
                    Issuer: {data.issuer_name} (<code className="font-mono">{data.issuer_did}</code>) · Status: <b>{data.status}</b>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {Object.entries(data.checks || {}).map(([k, v]: any) => (
                  <div key={k} className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                    <div className="text-slate-500 capitalize">{k.replace(/_/g, " ")}</div>
                    <div className={`font-bold mt-1 ${v ? "text-emerald-500" : "text-rose-500"}`}>{v ? "PASS" : "FAIL"}</div>
                  </div>
                ))}
              </div>

              <div className="space-y-2 text-xs">
                <div><span className="font-semibold">SHA-256 Digest:</span> <code className="font-mono break-all text-slate-500">{data.sha256_hash}</code></div>
                <div><span className="font-semibold">Ed25519 Signature:</span> <code className="font-mono break-all text-slate-500">{data.ed25519_signature}</code></div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2">
                <h2 className="font-bold text-sm">Verified Skills Snapshot</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(data.payload_json?.credentialSubject?.verifiedSkills || []).map((s: any) => (
                    <div key={s.skill} className="rounded-xl bg-slate-100 dark:bg-slate-800/70 p-2.5 text-xs flex justify-between items-center">
                      <span className="font-semibold capitalize">{s.skill.replace(/-/g, " ")}</span>
                      <span className="font-mono text-emerald-500 font-bold">{s.score}/100</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <h2 className="font-bold text-sm">Interactive Tamper-Detection Check</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Edit a single character (for example, inflate a skill score) and re-verify against the issuer&apos;s Ed25519 public key.
                </p>
                <textarea
                  className="sb-input font-mono text-[11px] h-48"
                  value={tamperInput}
                  onChange={(e) => setTamperInput(e.target.value)}
                />
                <button onClick={handleTamperCheck} className="sb-btn-primary text-xs">
                  Verify Signature Against Issuer Key
                </button>
                {tamperResult && (
                  <div className={`rounded-xl border p-3 text-xs font-medium ${tamperResult.valid ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400" : "border-rose-500/40 bg-rose-500/10 text-rose-400"}`}>
                    {tamperResult.explanation}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

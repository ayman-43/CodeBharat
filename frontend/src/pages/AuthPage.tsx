import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, KeyRound } from "lucide-react";
import { BrandLogo } from "../components/layout/BrandLogo";
import { useAuth } from "../context/AuthContext";

const DEMO_ACCOUNTS = [
  { label: "Student (Ananya)", email: "ananya@demo.skillbridge.ai", bg: "bg-haldi-200 hover:bg-haldi" },
  { label: "Recruiter (DataPulse)", email: "recruiter@demo.skillbridge.ai", bg: "bg-peacock-200 hover:bg-peacock-300" },
  { label: "Admin (VidyaTech)", email: "admin@demo.skillbridge.ai", bg: "bg-bsky-200 hover:bg-bsky-300" },
];

export default function AuthPage() {
  const [params] = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">(params.get("mode") === "register" ? "register" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"student" | "recruiter" | "admin">("student");
  const [companyName, setCompanyName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const { login, register } = useAuth();
  const navigate = useNavigate();

  const routeByRole = (r: string, onboarded: boolean) => {
    if (r === "recruiter") navigate("/recruiter");
    else if (r === "admin") navigate("/admin");
    else navigate(onboarded ? "/student" : "/student/onboarding");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const u =
        mode === "login"
          ? await login(email, password)
          : await register({ full_name: fullName, email, password, role, company_name: companyName });
      routeByRole(u.role, u.onboarding_completed);
    } catch (err: any) {
      setError(err.message || "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  const handleDemoFill = async (demoEmail: string) => {
    setError(""); setEmail(demoEmail); setPassword("DemoPass123!"); setMode("login"); setBusy(true);
    try {
      const u = await login(demoEmail, "DemoPass123!");
      routeByRole(u.role, u.onboarding_completed);
    } catch (err: any) {
      setError(err.message || "Demo sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center graph-paper p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="flex justify-center">
          <Link to="/"><BrandLogo /></Link>
        </div>

        <div className="rounded-3xl border-[3px] border-ink bg-paper p-6 sm:p-8 shadow-sticker-lg space-y-5">
          <div className="grid grid-cols-2 rounded-xl border-[2.5px] border-ink bg-stone p-1 gap-1">
            <button
              type="button"
              onClick={() => { setMode("login"); setError(""); }}
              className={`rounded-lg py-2 font-display text-xs font-bold transition ${mode === "login" ? "bg-haldi border-2 border-ink shadow-sticker-sm" : "text-ink/60"}`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode("register"); setError(""); }}
              className={`rounded-lg py-2 font-display text-xs font-bold transition ${mode === "register" ? "bg-haldi border-2 border-ink shadow-sticker-sm" : "text-ink/60"}`}
            >
              Register
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <>
                <div>
                  <label className="text-xs font-bold">Full Name</label>
                  <input className="sb-input mt-1" value={fullName} onChange={(e) => setFullName(e.target.value)} required placeholder="e.g. Meera Nair" />
                </div>
                <div>
                  <label className="text-xs font-bold">Portal Role</label>
                  <select className="sb-input mt-1" value={role} onChange={(e) => setRole(e.target.value as any)}>
                    <option value="student">Student / Learner</option>
                    <option value="recruiter">Company / Recruiter</option>
                    <option value="admin">Institution / Admin</option>
                  </select>
                </div>
                {role === "recruiter" && (
                  <div>
                    <label className="text-xs font-bold">Company Name</label>
                    <input className="sb-input mt-1" value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. DataPulse Labs" />
                  </div>
                )}
              </>
            )}

            <div>
              <label className="text-xs font-bold">Email</label>
              <input type="email" className="sb-input mt-1" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@example.com" />
            </div>
            <div>
              <label className="text-xs font-bold">Password</label>
              <input type="password" className="sb-input mt-1" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} placeholder="••••••••" />
            </div>

            {error && (
              <div className="rounded-xl border-[2.5px] border-ink bg-rani-200 px-3 py-2 text-xs font-bold text-ink">
                {error}
              </div>
            )}

            <button type="submit" disabled={busy} className="sb-btn-primary w-full py-3">
              {busy ? "Please wait…" : mode === "login" ? "Sign In" : "Create Account"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="border-t-[2.5px] border-ink/15 pt-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-display font-bold uppercase tracking-wider text-ink/70">
              <KeyRound className="h-3.5 w-3.5" /> Quick Demo Portals
            </div>
            <div className="grid grid-cols-1 gap-2">
              {DEMO_ACCOUNTS.map((d) => (
                <button
                  key={d.email}
                  type="button"
                  disabled={busy}
                  onClick={() => handleDemoFill(d.email)}
                  className={`flex items-center justify-between rounded-xl border-[2.5px] border-ink px-3.5 py-2.5 text-xs font-bold text-ink shadow-sticker-sm transition hover:-translate-y-px ${d.bg}`}
                >
                  <span>{d.label}</span>
                  <span className="font-mono text-[10px] opacity-75">{d.email}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

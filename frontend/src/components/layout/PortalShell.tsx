import React, { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Globe, X } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { apiFetch } from "../../lib/api";
import { UI_STRINGS, type UiLang } from "../../lib/i18n";
import { BrandLogo } from "./BrandLogo";

interface ToolLink {
  name: string;
  to: string;
}
interface ToolGroup {
  id: string;
  title: string;
  tools: ToolLink[];
}

export function PortalShell({ children, title, subtitle }: { children: React.ReactNode; title?: string; subtitle?: string }) {
  const { user, logout } = useAuth();
  const { lang, setLang } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const t = UI_STRINGS[lang];

  useEffect(() => {
    setMenuOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  const { data: notifications = [] } = useQuery<any[]>({
    queryKey: ["live-notifications", user?.id],
    queryFn: () => apiFetch("/api/student/notifications"),
    enabled: !!user,
    refetchInterval: 8000,
  });
  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const liveExamAlert = user?.role === "student" ? notifications.find((n) => n.kind === "exam_started" && !n.is_read) : null;

  const markReadAndGo = async (n: any) => {
    try {
      await apiFetch(`/api/student/notifications/${n.id}/read`, { method: "PATCH" });
      qc.invalidateQueries({ queryKey: ["live-notifications"] });
    } catch {}
    setNotifOpen(false);
    if (n.action_url) navigate(n.action_url);
  };

  const markAllRead = async () => {
    await apiFetch("/api/student/notifications/read-all", { method: "POST" });
    qc.invalidateQueries({ queryKey: ["live-notifications"] });
  };

  // CodeBharat Quick Pill Links per Role
  const quickLinks =
    user?.role === "recruiter"
      ? [
          { name: "Dashboard", to: "/recruiter", bg: "bg-haldi-200" },
          { name: "Jobs & ATS", to: "/recruiter/jobs", bg: "bg-rani-200" },
          { name: "Blind Talent", to: "/recruiter/candidates", bg: "bg-peacock-200" },
          { name: "Live Exams", to: "/recruiter/interviews", bg: "bg-bsky-200" },
        ]
      : user?.role === "admin"
        ? [
            { name: "Analytics", to: "/admin", bg: "bg-haldi-200" },
            { name: "Users", to: "/admin/users", bg: "bg-rani-200" },
            { name: "Appeals & Audit", to: "/admin/audit", bg: "bg-peacock-200" },
            { name: "System Status", to: "/admin/config", bg: "bg-bsky-200" },
          ]
        : [
            { name: "Profile", to: "/student/profile", bg: "bg-rani-200" },
            { name: "Skill Graph", to: "/student/skill-graph", bg: "bg-haldi-200" },
            { name: "Roadmap", to: "/student/roadmap", bg: "bg-peacock-200" },
            { name: "Lab", to: "/student/lab", bg: "bg-rani-200" },
            { name: "Jobs & ATS", to: "/student/opportunities", bg: "bg-bsky-200" },
          ];

  // Categorized full-screen Haldi menu groups
  const toolGroups: ToolGroup[] =
    user?.role === "recruiter"
      ? [
          {
            id: "rec-core",
            title: "Hiring Pipeline",
            tools: [
              { name: "Recruiter Dashboard", to: "/recruiter" },
              { name: "Jobs & ATS Parser", to: "/recruiter/jobs" },
            ],
          },
          {
            id: "rec-talent",
            title: "Blind Discovery",
            tools: [
              { name: "Blind Talent Discovery", to: "/recruiter/candidates" },
              { name: "Compare Candidates", to: "/recruiter/compare" },
            ],
          },
          {
            id: "rec-eval",
            title: "Exams & Evaluation",
            tools: [
              { name: "Blind Exams & Live Interviews", to: "/recruiter/interviews" },
              { name: "Proof-of-Work Reviews", to: "/recruiter/challenges" },
            ],
          },
        ]
      : user?.role === "admin"
        ? [
            {
              id: "adm-all",
              title: "Institution Portal",
              tools: [
                { name: "Cohort Analytics", to: "/admin" },
                { name: "Users & Companies", to: "/admin/users" },
                { name: "Appeals & Audit Logs", to: "/admin/audit" },
                { name: "System & Fairness Config", to: "/admin/config" },
              ],
            },
          ]
        : [
            {
              id: "st-verify",
              title: "Verify Skills",
              tools: [
                { name: t.dashboard, to: "/student" },
                { name: "My Profile & Resume", to: "/student/profile" },
                { name: t.projects, to: "/student/projects" },
                { name: t.viva, to: "/student/viva" },
                { name: t.assessments, to: "/student/assessments" },
              ],
            },
            {
              id: "st-plan",
              title: "Plan Career",
              tools: [
                { name: t.skillGraph, to: "/student/skill-graph" },
                { name: t.roadmap, to: "/student/roadmap" },
                { name: t.twin, to: "/student/digital-twin" },
                { name: t.rag, to: "/student/rag" },
                { name: "AI Experiment Lab", to: "/student/lab" },
              ],
            },
            {
              id: "st-jobs",
              title: "Get Hired",
              tools: [
                { name: t.opportunities, to: "/student/opportunities" },
                { name: t.radar, to: "/student/radar" },
                { name: t.challenges, to: "/student/challenges" },
                { name: t.interviews, to: "/student/interviews" },
              ],
            },
            {
              id: "st-cred",
              title: "Proof & Growth",
              tools: [
                { name: t.passport, to: "/student/passport" },
                { name: t.growth, to: "/student/growth" },
                { name: "Coding Sandbox", to: "/interview/practice" },
              ],
            },
          ];

  const initial = (user?.full_name || user?.email || "?").trim().charAt(0).toUpperCase();
  const homePath = user?.role === "recruiter" ? "/recruiter" : user?.role === "admin" ? "/admin" : "/student";

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  return (
    <div className="min-h-screen flex flex-col bg-stone/60 text-ink">
      {/* CodeBharat Iconic TopBar (explicit opaque bg & clean z-index) */}
      <header
        className="fixed inset-x-0 top-0 z-40 h-16 border-b-[2.5px] border-ink bg-paper"
        style={{ backgroundColor: "#FFFFFF", color: "#1B1446" }}
      >
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to={homePath} className="shrink-0 whitespace-nowrap" aria-label="SkillBridge home">
            <BrandLogo />
          </Link>

          <nav aria-label="Popular tools" className="hidden items-center gap-1 lg:flex">
            {quickLinks.map((q) => (
              <NavLink
                key={q.to}
                to={q.to}
                end={q.to === "/recruiter" || q.to === "/admin"}
                className={({ isActive }) =>
                  `rounded-full border-[2.5px] px-4 py-1.5 text-sm font-bold text-ink transition-colors ${
                    isActive ? `border-ink ${q.bg}` : "border-transparent hover:border-ink hover:bg-stone"
                  }`
                }
              >
                {q.name}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {/* Language switcher */}
            <div className="hidden sm:flex items-center gap-1 rounded-xl border-[2.5px] border-ink bg-paper px-2 py-1 shadow-sticker-sm">
              <Globe className="h-3.5 w-3.5 text-ink" />
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as UiLang)}
                className="bg-transparent text-xs font-bold text-ink focus:outline-none cursor-pointer"
                aria-label="Interface language"
              >
                <option value="en">EN</option>
                <option value="hi">हिन्दी</option>
                <option value="kn">ಕನ್ನಡ</option>
              </select>
            </div>

            {/* Live Notification Bell */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((o) => !o)}
                className="relative grid h-10 w-10 place-items-center rounded-xl border-[2.5px] border-ink bg-paper text-ink shadow-sticker-sm hover:bg-haldi transition"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full border-2 border-ink bg-rani px-1 text-[10px] font-black text-ink">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border-[2.5px] border-ink bg-paper shadow-sticker-lg z-50 overflow-hidden">
                  <div className="flex items-center justify-between border-b-[2.5px] border-ink bg-haldi px-4 py-2.5 text-xs">
                    <span className="font-display font-bold">Alerts ({unreadCount})</span>
                    {unreadCount > 0 && (
                      <button onClick={markAllRead} className="underline font-bold">Mark all read</button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y-2 divide-ink/10">
                    {notifications.length === 0 ? (
                      <p className="p-4 text-xs text-ink/60 text-center">No notifications yet.</p>
                    ) : (
                      notifications.map((n) => (
                        <button
                          key={n.id}
                          onClick={() => markReadAndGo(n)}
                          className={`w-full text-left px-4 py-3 text-xs transition hover:bg-haldi-100 ${!n.is_read ? "bg-rani-100/60" : ""}`}
                        >
                          <div className="font-bold flex items-center justify-between gap-2">
                            <span className={n.kind === "exam_started" ? "text-cbred-600" : "text-ink"}>{n.title}</span>
                            {!n.is_read && <i className="h-2.5 w-2.5 rounded-full border border-ink bg-rani shrink-0" />}
                          </div>
                          <p className="text-ink/70 mt-0.5 line-clamp-2">{n.message}</p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* CodeBharat Iconic "All tools" Button */}
            <button
              onClick={() => setMenuOpen(true)}
              aria-expanded={menuOpen}
              className="flex h-10 items-center gap-2 rounded-xl border-[2.5px] border-ink bg-ink px-3 font-display text-xs font-bold text-paper shadow-sticker-rani transition-transform hover:-translate-y-px active:translate-y-[2px] active:shadow-none sm:px-4"
            >
              <span aria-hidden className="grid grid-cols-2 gap-[3px]">
                <i className="h-[5px] w-[5px] rounded-full bg-haldi" />
                <i className="h-[5px] w-[5px] rounded-full bg-rani" />
                <i className="h-[5px] w-[5px] rounded-full bg-peacock-300" />
                <i className="h-[5px] w-[5px] rounded-full bg-bsky-300" />
              </span>
              <span className="hidden sm:inline">All tools</span>
              <span className="sm:hidden">Menu</span>
            </button>

            <Link
              to={user?.role === "student" ? "/student/profile" : homePath}
              aria-label="Your profile"
              className="grid h-10 w-10 place-items-center rounded-full border-[2.5px] border-ink bg-rani font-display text-sm font-black text-ink shadow-sticker-sm hover:bg-haldi transition"
            >
              {initial}
            </Link>
          </div>
        </div>
      </header>

      {/* Full-Screen Haldi All-Tools Drawer (100% opaque #FFC21A, highest z-index) */}
      {menuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="All tools"
          className="fixed inset-0 z-[999] overflow-y-auto"
          style={{ backgroundColor: "#FFC21A", color: "#1B1446" }}
        >
          <div className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
            <div className="flex h-12 items-center justify-between">
              <span className="font-display text-xl font-black">
                SkillBridge<span className="text-rani">.</span>{" "}
                <span className="ml-2 rounded-full border-2 border-ink bg-paper px-2.5 py-0.5 text-[10px] font-bold uppercase align-middle">
                  {user?.role}
                </span>
              </span>
              <button
                onClick={() => setMenuOpen(false)}
                className="grid h-11 w-11 place-items-center rounded-xl border-[2.5px] border-ink bg-paper shadow-sticker-sm"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="mt-8 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {toolGroups.map((g) => (
                <section key={g.id}>
                  <h2 className="border-b-[2.5px] border-ink pb-2 font-display text-base font-extrabold">{g.title}</h2>
                  <ul className="mt-3 space-y-1">
                    {g.tools.map((item) => {
                      const here = location.pathname === item.to;
                      return (
                        <li key={item.to}>
                          <Link
                            to={item.to}
                            className={`block rounded-lg px-2 py-1.5 text-lg font-bold leading-snug hover:bg-paper ${here ? "bg-paper underline decoration-rani decoration-[3px] underline-offset-4" : ""}`}
                          >
                            {item.name}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </nav>

            <div className="mt-12 flex flex-wrap items-center gap-3 border-t-[2.5px] border-ink pt-6">
              <Link to="/" className="rounded-xl border-[2.5px] border-ink bg-paper px-4 py-2 font-bold shadow-sticker-sm">Home</Link>
              {user?.role === "student" && (
                <Link to="/student/profile" className="rounded-xl border-[2.5px] border-ink bg-paper px-4 py-2 font-bold shadow-sticker-sm">My Profile</Link>
              )}
              <button onClick={handleLogout} className="rounded-xl border-[2.5px] border-ink bg-ink px-4 py-2 font-bold text-paper shadow-sticker-sm">
                {t.signOut}
              </button>
              <span className="ml-auto truncate text-sm font-bold">{user?.full_name} · {user?.email}</span>
            </div>
          </div>
        </div>
      )}

      {/* High-priority LIVE EXAM alert banner */}
      <div className="pt-16">
        {liveExamAlert && (
          <div className="border-b-[2.5px] border-ink bg-rani text-ink px-4 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full border-2 border-ink bg-haldi animate-pulse" />
              <span>{liveExamAlert.title} — {liveExamAlert.message}</span>
            </div>
            <button
              onClick={() => markReadAndGo(liveExamAlert)}
              className="rounded-lg border-2 border-ink bg-haldi px-3 py-1 font-display font-bold shadow-sticker-sm"
            >
              Join Exam Now →
            </button>
          </div>
        )}

        {/* Page Heading Strip */}
        {(title || subtitle) && (
          <div className="graph-paper border-b-[2.5px] border-ink">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 py-5">
              {title && <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink">{title}</h1>}
              {subtitle && <p className="text-sm font-medium text-ink/70 mt-1">{subtitle}</p>}
            </div>
          </div>
        )}

        <main className="mx-auto max-w-7xl w-full px-4 sm:px-6 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}

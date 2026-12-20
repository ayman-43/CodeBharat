import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { BrandLogo } from "../components/layout/BrandLogo";
import { CareerTicker, LanguageStamp, PuffyHeadline, StickerBoard } from "../components/cb/HeroBits";

const STICKER_GROUPS = [
  {
    id: "verify",
    title: "Verify Skills",
    bg: "bg-haldi",
    tilt: -1.5,
    items: [
      { name: "10-Agent Repo Check", does: "Real AST + code quality analysis" },
      { name: "Project Defence Viva", does: "Text & voice technical Q&A" },
      { name: "Adaptive Tests", does: "English · Hindi · Kannada" },
      { name: "Kaggle .ipynb Check", does: "Cell-level ML hygiene audit" },
    ],
  },
  {
    id: "plan",
    title: "Plan Career",
    bg: "bg-rani",
    tilt: 1.4,
    items: [
      { name: "Interactive Skill Graph", does: "Verified vs claimed vs target" },
      { name: "YouTube Roadmap", does: "Real tutorials + week plan" },
      { name: "Career Digital Twin", does: "What-If role simulation" },
      { name: "Groq RAG Assistant", does: "Grounded in your resume & proof" },
    ],
  },
  {
    id: "hire",
    title: "Get Hired",
    bg: "bg-peacock-300",
    tilt: 1.2,
    items: [
      { name: "Tavily Live Jobs", does: "Real-time postings matched to you" },
      { name: "LLM Resume Gate", does: "Groq verifies CV authenticity" },
      { name: "Blind Coding Exams", does: "Schedule alerts & live start ping" },
      { name: "Proof-of-Work Arena", does: "Solve real company problems" },
    ],
  },
  {
    id: "trust",
    title: "Proof & Trust",
    bg: "bg-bsky-200",
    tilt: -1.2,
    items: [
      { name: "Ed25519 Skill Passport", does: "W3C VC + SHA-256 + QR" },
      { name: "Public Tamper Verifier", does: "Instant employer check" },
      { name: "Blind Recruitment", does: "College & CGPA hidden fairly" },
      { name: "Institution Analytics", does: "Cohort readiness & appeals" },
    ],
  },
];

export default function LandingPage() {
  const [goal, setGoal] = useState("");
  const navigate = useNavigate();

  const launchGoal = (value: string) => {
    const g = value.trim();
    navigate(g ? `/auth?goal=${encodeURIComponent(g)}` : "/auth");
  };

  return (
    <div className="min-h-screen bg-paper text-ink overflow-x-clip">
      {/* CodeBharat TopBar */}
      <header className="sticky top-0 z-40 h-16 border-b-[2.5px] border-ink bg-paper">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <BrandLogo />
          <div className="flex items-center gap-2.5">
            <Link to="/verify/demo" className="hidden sm:inline-flex rounded-full border-[2.5px] border-transparent hover:border-ink hover:bg-haldi-200 px-4 py-1.5 text-sm font-bold text-ink transition">
              Verify Passport
            </Link>
            <Link to="/auth" className="sb-btn-secondary py-2 text-xs">Sign In</Link>
            <Link to="/auth?mode=register" className="sb-btn-primary py-2 text-xs">
              Get Started <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero: CodeBharat Notebook Graph Paper */}
      <section className="graph-paper border-b-[3px] border-ink">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:grid-cols-[1.55fr_1fr]">
          <div className="relative">
            <p className="speech-bubble inline-block -rotate-2 rounded-2xl border-[2.5px] border-ink bg-paper px-4 py-1.5 text-sm font-bold shadow-sticker-sm">
              Sl No. 3 · The Unproven Talent
            </p>
            <div className="relative mt-6">
              <PuffyHeadline lines={["Prove Your", "Skill."]} />
              <LanguageStamp />
            </div>
            <p className="mt-6 max-w-xl text-xl font-semibold text-ink/85">
              Don&apos;t just ask students what they know. Make them demonstrate it, verify the evidence, and connect them directly with hiring teams.
            </p>

            <form
              className="mt-7 flex max-w-2xl items-stretch rounded-2xl border-[3px] border-ink bg-paper p-1.5 shadow-sticker-lg focus-within:ring-[3px] focus-within:ring-bsky"
              onSubmit={(e) => {
                e.preventDefault();
                launchGoal(goal);
              }}
            >
              <input
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="e.g. Data Scientist, AI Engineer…"
                className="h-14 min-w-0 flex-1 bg-transparent px-4 text-lg font-medium placeholder:text-ink/40 focus:outline-none"
              />
              <button
                type="submit"
                className="h-14 shrink-0 rounded-xl border-[2.5px] border-ink bg-rani px-6 font-display text-sm font-extrabold text-ink hover:bg-haldi transition active:translate-y-0.5 sm:px-8"
              >
                Show me
              </button>
            </form>
            <p className="mt-3 text-xs font-semibold text-ink/60">
              Try demo accounts with password <code className="rounded bg-haldi-200 px-1.5 py-0.5 font-mono font-bold text-ink">DemoPass123!</code> — Student, Recruiter &amp; Admin portals ready.
            </p>
          </div>

          <StickerBoard onPick={launchGoal} />
        </div>
      </section>

      {/* Full-width Career Ticker Band */}
      <CareerTicker onPick={launchGoal} />

      {/* Four Slap-Animated Tilted Sticker Cards (Exact CodeBharat Layout) */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="font-display text-2xl font-black sm:text-3xl">Everything inside SkillBridge AI</h2>
          <Link to="/auth" className="sb-btn-primary text-xs">Launch Live Demo <ArrowRight className="h-4 w-4" /></Link>
        </div>

        <div className="mt-10 grid gap-8 md:grid-cols-2 md:gap-10">
          {STICKER_GROUPS.map((g, i) => (
            <section
              key={g.id}
              className={`animate-slap rounded-3xl border-[3px] border-ink p-6 shadow-sticker-lg sm:p-7 ${g.bg} text-ink`}
              style={{ ["--tilt" as any]: `${g.tilt}deg`, animationDelay: `${120 + i * 90}ms` }}
            >
              <h3 className="font-display text-2xl font-extrabold sm:text-3xl">{g.title}</h3>
              <ul className="mt-4 divide-y-2 divide-ink/20">
                {g.items.map((t) => (
                  <li key={t.name}>
                    <Link to="/auth" className="group flex flex-col py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                      <span className="text-lg font-bold group-hover:underline group-hover:decoration-[3px] group-hover:underline-offset-4">
                        {t.name}
                      </span>
                      <span className="text-sm font-medium opacity-80 sm:text-right">{t.does}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}

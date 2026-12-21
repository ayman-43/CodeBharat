import { Globe } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import type { UiLang } from "../lib/i18n";

const OPTIONS: { value: UiLang; label: string }[] = [
  { value: "en", label: "EN" },
  { value: "hi", label: "हिन्दी" },
  { value: "kn", label: "ಕನ್ನಡ" },
];

export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { lang, setLang } = useTheme();
  return (
    <div
      translate="no"
      className={`flex items-center gap-1 rounded-xl border-[2.5px] border-ink bg-paper px-2 py-1 shadow-sticker-sm ${className}`}
    >
      <Globe className="h-3.5 w-3.5 text-ink" />
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value as UiLang)}
        className="bg-transparent text-xs font-bold text-ink focus:outline-none cursor-pointer"
        aria-label="Interface language"
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

// Pages inside PortalShell already show the switcher in their header.
const PORTAL_PREFIXES = ["/student", "/recruiter", "/admin"];

/** Floating switcher for pages without the portal header (landing, sign-in, verifier, interview room, onboarding). */
export function FloatingLanguageSwitcher() {
  const { pathname } = useLocation();
  const inPortal = PORTAL_PREFIXES.some((p) => pathname.startsWith(p)) && pathname !== "/student/onboarding";
  if (inPortal) return null;
  return <LanguageSwitcher className="fixed bottom-4 left-4 z-[60]" />;
}

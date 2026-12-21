import React, { createContext, useContext, useEffect, useState } from "react";
import type { UiLang } from "../lib/i18n";
import { setUiLanguage } from "../i18n/runtime";

interface ThemeContextValue {
  dark: boolean;
  toggleTheme: () => void;
  lang: UiLang;
  setLang: (l: UiLang) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // CodeBharat uses crisp paper-white neo-brutalist theme as its signature house style
  const [dark, setDark] = useState<boolean>(false);
  const [lang, setLangState] = useState<UiLang>(() => {
    const saved = localStorage.getItem("sb_lang") as UiLang | null;
    return saved && ["en", "hi", "kn"].includes(saved) ? saved : "en";
  });

  useEffect(() => {
    document.documentElement.classList.remove("dark");
    localStorage.setItem("sb_theme", "light");
  }, [dark]);

  useEffect(() => {
    setUiLanguage(lang).catch((err) => console.warn("Could not load language", lang, err));
  }, [lang]);

  const setLang = (l: UiLang) => {
    setLangState(l);
    localStorage.setItem("sb_lang", l);
  };

  return (
    <ThemeContext.Provider value={{ dark, toggleTheme: () => setDark(false), lang, setLang }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}

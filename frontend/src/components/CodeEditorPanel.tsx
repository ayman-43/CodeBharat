import Editor from "@monaco-editor/react";
import { useTheme } from "../context/ThemeContext";

export function CodeEditorPanel({
  language,
  value,
  onChange,
  onPasteAttempt,
  height = "360px",
}: {
  language: string;
  value: string;
  onChange: (val: string) => void;
  onPasteAttempt?: () => void;
  height?: string;
}) {
  const { dark } = useTheme();
  const monacoLang = language === "cpp" ? "cpp" : language;

  return (
    <div
      className="rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700"
      onPaste={() => {
        if (onPasteAttempt) onPasteAttempt();
      }}
    >
      <Editor
        height={height}
        language={monacoLang}
        theme={dark ? "vs-dark" : "light"}
        value={value}
        onChange={(v) => onChange(v ?? "")}
        options={{
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: "JetBrains Mono, monospace",
          scrollBeyondLastLine: false,
          automaticLayout: true,
          wordWrap: "on",
          padding: { top: 12 },
        }}
      />
    </div>
  );
}

import { useEffect, useState } from "react";
import { Download, FileText, Loader2, ShieldCheck, X } from "lucide-react";
import { apiFetch, getToken } from "../lib/api";

export function ResumeViewerModal({ resumeId, filename, onClose }: { resumeId: string; filename: string; onClose: () => void }) {
  const [detail, setDetail] = useState<any>(null);
  const [blobUrl, setBlobUrl] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const isPdf = filename.toLowerCase().endsWith(".pdf");

  useEffect(() => {
    let activeUrl = "";
    setLoading(true); setErr("");
    (async () => {
      try {
        const d = await apiFetch(`/api/student/resumes/${resumeId}`);
        setDetail(d);
        if (d.has_file) {
          const token = getToken();
          const resp = await fetch(`/api/student/resumes/${resumeId}/file`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          });
          if (resp.ok) {
            const blob = await resp.blob();
            activeUrl = URL.createObjectURL(blob);
            setBlobUrl(activeUrl);
          }
        }
      } catch (e: any) {
        setErr(e.message || "Could not load resume.");
      } finally {
        setLoading(false);
      }
    })();
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [resumeId]);

  const handleDownload = () => {
    if (!blobUrl) return;
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename;
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4"
      style={{ backgroundColor: "rgba(27, 20, 70, 0.72)" }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-3xl border-[3px] border-ink shadow-sticker-lg overflow-hidden"
        style={{ backgroundColor: "#FFFFFF", color: "#1B1446" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between gap-3 border-b-[2.5px] border-ink px-5 py-3.5"
          style={{ backgroundColor: "#FFC21A" }}
        >
          <div className="min-w-0 flex items-center gap-2">
            <FileText className="h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <div className="font-display font-bold text-sm truncate">{filename}</div>
              {detail?.doc_verification?.candidate_name && (
                <div className="text-[11px] font-bold flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Resume · {detail.doc_verification.candidate_name} · ATS {detail.quality_score}/100
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {blobUrl && (
              <button onClick={handleDownload} className="sb-btn-secondary py-1.5 text-xs">
                <Download className="h-3.5 w-3.5" /> Download
              </button>
            )}
            <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl border-2 border-ink bg-paper" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5 bg-stone">
          {loading ? (
            <div className="py-16 flex items-center justify-center gap-2 text-sm font-bold">
              <Loader2 className="h-5 w-5 animate-spin" /> Loading resume…
            </div>
          ) : err ? (
            <div className="rounded-xl border-2 border-ink bg-rani-200 p-4 text-xs font-bold">{err}</div>
          ) : isPdf && blobUrl ? (
            <iframe src={blobUrl} title={filename} className="w-full h-[68vh] rounded-xl border-2 border-ink bg-paper" />
          ) : (
            <div className="space-y-4">
              {detail?.parsed_data?.skills?.length > 0 && (
                <div className="rounded-xl border-2 border-ink bg-peacock-100 p-3 text-xs">
                  <b>Detected Skills:</b> {detail.parsed_data.skills.join(", ")}
                </div>
              )}
              <pre className="rounded-xl border-2 border-ink bg-paper p-5 text-xs font-mono whitespace-pre-wrap leading-relaxed max-h-[58vh] overflow-auto">
                {detail?.extracted_text || "No readable text available."}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

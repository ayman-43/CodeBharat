import { apiFetch } from "../../lib/api";
import type { AnalysisResult, ExperimentJSON } from "./types";

// The Lab talks to the CodeBharat backend, which holds the LLM keys and picks the provider.
export function analyzeExperiment(experiment: ExperimentJSON): Promise<AnalysisResult> {
  return apiFetch<AnalysisResult>("/api/lab/analyze", {
    method: "POST",
    body: JSON.stringify({ experiment }),
  });
}

export async function requestHint(experiment: ExperimentJSON, question: string): Promise<string> {
  const res = await apiFetch<{ hint: string }>("/api/lab/hint", {
    method: "POST",
    body: JSON.stringify({ experiment, question }),
  });
  return res.hint;
}

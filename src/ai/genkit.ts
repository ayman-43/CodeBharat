/**
 * Genkit AI Configuration — Vertex AI (Production)
 *
 * Uses the @genkit-ai/google-genai plugin with vertexAI() initializer
 * to authenticate via Application Default Credentials (ADC).
 *
 * This routes all AI calls through your billable GCP project (careerlens-1),
 * using the Vertex AI endpoint (aiplatform.googleapis.com).
 *
 * Auth: `gcloud auth application-default login` (local dev)
 *       or GCE/Cloud Run default service account (production).
 *
 * Model: gemini-2.5-flash (stable, billable, high-quality)
 *
 * IMPORTANT: Initialization is lazy (deferred to first call) to prevent
 * build-time crashes in CI environments without GCP credentials.
 */

import { genkit, type Genkit } from 'genkit';
import { vertexAI, googleAI } from '@genkit-ai/google-genai';

/**
 * AI_PROVIDER=googleai -> Gemini Developer API with GEMINI_API_KEY (AI Studio key, no gcloud needed).
 * Anything else (default) -> Vertex AI via Application Default Credentials, as before.
 */
export const AI_PROVIDER = process.env.AI_PROVIDER === 'googleai' ? 'googleai' : 'vertexai';
// gemini-2.5-flash is closed to new Gemini API accounts, so API-key mode defaults to gemini-3.5-flash.
// Override with GEMINI_MODEL_NAME (e.g. gemini-flash-latest).
const MODEL_NAME = process.env.GEMINI_MODEL_NAME
  || (AI_PROVIDER === 'googleai' ? 'gemini-3.5-flash' : 'gemini-2.5-flash');
export const GEMINI_MODEL = `${AI_PROVIDER}/${MODEL_NAME}`;

let _ai: Genkit | null = null;

/**
 * Lazily initialize the Genkit instance on first use.
 * This prevents build-time failures in CI (GitHub Actions)
 * where GCP credentials are not available.
 */
function getAI(): Genkit {
  if (!_ai) {
    const PROJECT_ID = process.env.GOOGLE_CLOUD_PROJECT_ID
      || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
      || 'careerlens-1';

    const LOCATION = process.env.GOOGLE_CLOUD_LOCATION || 'us-central1';

    _ai = genkit({
      plugins: [
        AI_PROVIDER === 'googleai'
          ? googleAI({ apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY })
          : vertexAI({
              projectId: PROJECT_ID,
              location: LOCATION,
            }),
      ],
      model: GEMINI_MODEL,
    });
  }
  return _ai;
}

/** @deprecated Use callGemini() instead. Exposed for legacy flows. */
export const ai = new Proxy({} as Genkit, {
  get(_target, prop, receiver) {
    return Reflect.get(getAI(), prop, receiver);
  },
});

/**
 * Shared helper: call Gemini via the centralized Genkit instance.
 * All services should use this instead of direct fetch() calls.
 */
// Lite answers in ~1.5 s; the newest full model can take a minute under load
const FALLBACK_MODEL = AI_PROVIDER === 'googleai' ? 'googleai/gemini-flash-lite-latest' : GEMINI_MODEL;
const isOverloaded = (e: unknown) => /503|overload|high demand|unavailable|429|RESOURCE_EXHAUSTED|quota/i.test(String((e as Error)?.message ?? e));
const isQuota = (e: unknown) => /429|quota|RESOURCE_EXHAUSTED/i.test(String((e as Error)?.message ?? e));

export async function callGemini(
  prompt: string,
  options: {
    model?: string;
    temperature?: number;
    maxOutputTokens?: number;
    topP?: number;
    topK?: number;
    outputSchema?: any;
  } = {}
): Promise<string> {
  const generate = (model: string) => getAI().generate({
    model,
    prompt,
    config: {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: options.maxOutputTokens ?? 4096,
      topP: options.topP ?? 0.9,
      topK: options.topK ?? 40,
    },
    ...(options.outputSchema ? { output: { schema: options.outputSchema } } : {}),
  });

  // Gemini is often briefly overloaded (503): retry once, then fall back to another model
  const primary = options.model || GEMINI_MODEL;
  let result;
  try {
    result = await generate(primary);
  } catch (e) {
    if (!isOverloaded(e)) throw e;
    try {
      // Out of quota: retrying the same model can't help, so go straight to the fallback
      if (isQuota(e)) throw e;
      await new Promise((r) => setTimeout(r, 1200));
      result = await generate(primary);
    } catch (e2) {
      if (!isOverloaded(e2) || FALLBACK_MODEL === primary) throw e2;
      console.warn(`[AI] ${primary} overloaded, using ${FALLBACK_MODEL}`);
      result = await generate(FALLBACK_MODEL);
    }
  }

  return result.text ?? '';
}

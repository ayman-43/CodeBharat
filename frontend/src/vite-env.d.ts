/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Backend WebSocket origin for production, e.g. wss://skillbridge-ai-backend-kappa.vercel.app */
  readonly VITE_WS_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Local backend for the dev proxy (override with VITE_PROXY_TARGET, e.g. to run a second backend)
const backend = process.env.VITE_PROXY_TARGET || "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: backend,
        changeOrigin: true,
        ws: true,
      },
      "/.well-known": {
        target: backend,
        changeOrigin: true,
      },
    },
  },
});

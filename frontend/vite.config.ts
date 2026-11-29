import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The backend (FastAPI, uvicorn --port 8000) serves REST under /api and the live
// SUMO frame stream under /ws. The dev server proxies both.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://127.0.0.1:8000", changeOrigin: true },
      "/ws": { target: "http://127.0.0.1:8000", ws: true, changeOrigin: true },
    },
  },
  build: {
    chunkSizeWarningLimit: 2500,
  },
});

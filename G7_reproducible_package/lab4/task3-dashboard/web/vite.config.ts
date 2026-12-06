import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// In development (`npm run dev`) /api is proxied to the API (default: the dashboard
// container on localhost:8088); in production the API serves the built files itself.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // one bundle of ~700 KB (~200 KB gzipped, mostly Recharts) is fine for a local dashboard
  build: { chunkSizeWarningLimit: 800 },
  server: {
    port: 5173,
    proxy: { "/api": process.env.API_URL ?? "http://localhost:8088" },
  },
});

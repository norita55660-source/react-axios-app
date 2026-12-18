import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "client",
  plugins: [react()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (/node_modules\/(three|@react-three)/.test(id)) return "three";
          if (/node_modules\/(recharts|d3-|victory)/.test(id)) return "charts";
          return undefined;
        },
      },
    },
  },
  server: { port: 5173, proxy: { "/api": "http://localhost:3001" } },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "client",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 1600, rollupOptions: { output: { manualChunks: { phaser: ["phaser"], react: ["react", "react-dom", "zustand"] } } } },
  server: {
    port: 3300,
    proxy: { "/api": "http://localhost:3301", "/ws": { target: "ws://localhost:3301", ws: true } },
  },
});

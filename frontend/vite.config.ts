import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  // Build straight into ../web, which the Go server serves
  build: { outDir: "../web", emptyOutDir: true },
});

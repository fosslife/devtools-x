import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";
import { defineConfig } from "vite";
import copyMonaco from "./vite/copyAssets.ts";

// https://vitejs.dev/config/
export default defineConfig({
  server: {
    port: 3000,
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [react(), copyMonaco()],

  build: {
    target: ["chrome95", "edge95", "esnext", "firefox95", "safari16"],
    sourcemap: false,
    rollupOptions: {
      plugins: [visualizer()],
      output: {
        sourcemap: false,
        // Vite 8 (Rolldown) only accepts the function form of manualChunks.
        manualChunks: (id) =>
          [
            "rehype-parse",
            "rehype-raw",
            "react-markdown",
            "quicktype-core",
            "lodash",
          ].find((name) => id.includes(`/node_modules/${name}/`)),
      },
    },
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import stylex from "@stylexjs/unplugin/vite";
import { closedLayersPlugin } from "./tools/closed-layers-plugin.ts";
import { manifestPlugin } from "./tools/manifest-plugin.ts";
import { noticesPlugin } from "./tools/notices-plugin.ts";

// Development only: point the proxy at another backend with CK_BACKEND=http://127.0.0.1:8318.
// The server sees the host name the page is open at, which decides whether passkeys work there.
const backend = {
  target: process.env.CK_BACKEND || "http://127.0.0.1:8317",
  changeOrigin: false,
};

export default defineConfig({
  base: "./",
  // The app's StyleX rules go in layer `app`, between Astryx's component atomics and the theme
  // (src/themes/layers.css). The header names the Astryx layers too, so the order holds when
  // this stylesheet loads first, as it does in dev.
  plugins: [
    // Every browser the dashboard supports reads woff2, and the server embeds every emitted
    // file, so Fontsource's .woff fallbacks would only add bytes to cooker's binary.
    {
      name: "figtree-woff2-only",
      enforce: "pre",
      transform(code, id) {
        if (id.includes("/@fontsource/figtree/") && id.endsWith(".css"))
          return code.replace(/,\s*url\([^)]*\.woff\)\s*format\(['"]woff['"]\)/g, "");
      },
    },
    stylex({
      useCSSLayers: { before: ["reset", "astryx-base"], prefix: "app", after: ["astryx-theme"] },
    }),
    react(),
    closedLayersPlugin(),
    // dist/licenses.json and dist/manifest.json, which the package ships.
    noticesPlugin(),
    manifestPlugin(),
  ],
  // cors: false lets OPTIONS requests reach the backend instead of Vite.
  server: {
    port: 5173,
    cors: false,
    proxy: { "/admin": backend, "/v1": backend, "/healthz": backend },
  },
  // cooker embeds the packaged dist in its binary.
  build: { target: "es2022", sourcemap: false, outDir: "dist" },
});

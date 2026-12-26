// `npm run build:demo`: the dashboard as a static site in dist-demo/, answered by the mock server
// inside the page (tools/demo/). Everything else is the real build's configuration.
import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig, normalizePath } from "vite";
import realConfig from "./vite.config.ts";

const node = fileURLToPath(new URL("./tools/demo/node.mjs", import.meta.url));
const mock = normalizePath(fileURLToPath(new URL("./tools/mock/server.mjs", import.meta.url)));
const passkey = normalizePath(fileURLToPath(new URL("./src/lib/passkey.ts", import.meta.url)));
const demoPasskey = fileURLToPath(new URL("./tools/demo/passkey.mjs", import.meta.url));
const ENTRY = 'src="/src/main.tsx"';

export default mergeConfig(
  realConfig,
  defineConfig({
    build: { outDir: "dist-demo" },
    resolve: {
      alias: { "node:http": node, "node:fs": node, "node:util": node, "node:crypto": node },
    },
    plugins: [
      {
        name: "demo-page",
        // Node has these two without an import; the mock's first line is for the shell.
        transform(code, id) {
          // No browser makes a passkey for a server that is not there.
          if (id === passkey) return `export * from ${JSON.stringify(demoPasskey)};`;
          if (id !== mock) return;
          const globals = `import { Buffer, process } from ${JSON.stringify(node)};\n`;
          return globals + code.replace(/^#!.*/, "");
        },
        transformIndexHtml: {
          // Before Vite reads the entry script from the page.
          order: "pre",
          handler(html) {
            // Without the swap the site would build and then ask its host for the API.
            if (!html.includes(ENTRY)) throw new Error(`index.html has no script with ${ENTRY}`);
            return {
              html: html.replace(ENTRY, 'src="/tools/demo/start.mjs"'),
              tags: [
                { tag: "meta", attrs: { name: "robots", content: "noindex" }, injectTo: "head" },
              ],
            };
          },
        },
      },
    ],
  }),
);

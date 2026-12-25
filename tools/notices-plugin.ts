// Writes dist/licenses.json: the license text of every npm package that ends up in the bundle,
// and of the files copied into src/. cooker builds its third-party notices from it.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

interface Notice {
  name: string;
  version: string;
  license: string;
  text: string;
}

const LICENSE_FILE = /^(licen[sc]e|copying)(\.[a-z]+)?$/i;

const META = "(c) Meta Platforms, Inc. and affiliates";
const MIT_META = `MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;

// Packages published without a license file.
const FALLBACK: Record<string, string> = {
  "@stylexjs/stylex": MIT_META,
  "@astryxdesign/core": MIT_META.replace(META, "(c) 2026 Meta Platforms, Inc"),
  "@astryxdesign/theme-neutral": MIT_META.replace(META, "(c) 2026 Meta Platforms, Inc"),
};

// Root directory of the package a module or asset path lives in, or null outside node_modules.
function packageRoot(path: string): string | null {
  const clean = path.split("?")[0];
  const marker = clean.lastIndexOf("node_modules/");
  if (marker < 0 || (marker > 0 && clean[marker - 1] !== "/")) return null;
  const parts = clean.slice(marker + "node_modules/".length).split("/");
  const name = parts[0].startsWith("@") ? parts.slice(0, 2) : parts.slice(0, 1);
  return join(clean.slice(0, marker), "node_modules", ...name);
}

function readNotice(root: string): Notice {
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const file = readdirSync(root)
    .filter((name) => LICENSE_FILE.test(name))
    .sort()[0];
  const license = typeof pkg.license === "string" ? pkg.license : (pkg.license?.type ?? "");
  const text = file
    ? readFileSync(join(root, file), "utf8").replace(/\r\n/g, "\n").trim()
    : FALLBACK[pkg.name];
  if (!text) throw new Error(`${pkg.name} ships no license file and has no entry in FALLBACK`);
  return { name: pkg.name, version: pkg.version, license, text };
}

// Copied into src/, so not in the module graph.
function vendored(): Notice[] {
  const license = new URL("../src/components/providerMarks.LICENSE", import.meta.url);
  return [
    {
      name: "@lobehub/icons-static-svg",
      version: "1.102.0",
      license: "MIT",
      text: readFileSync(license, "utf8").trim(),
    },
  ];
}

export function noticesPlugin(): Plugin {
  return {
    name: "bundle-notices",
    apply: "build",
    generateBundle(_options, bundle) {
      const roots = new Set<string>();
      for (const item of Object.values(bundle)) {
        const paths = item.type === "chunk" ? item.moduleIds : (item.originalFileNames ?? []);
        for (const path of paths) {
          const root = packageRoot(path);
          if (root && existsSync(join(root, "package.json"))) roots.add(root);
        }
      }
      // One entry per version, however many copies of it are installed.
      const found = [...roots].map(readNotice).concat(vendored());
      const notices = [...new Map(found.map((n) => [`${n.name}@${n.version}`, n])).values()].sort(
        (a, b) => a.name.localeCompare(b.name, "en") || a.version.localeCompare(b.version, "en"),
      );
      const source = `${JSON.stringify(notices, null, 1)}\n`;
      this.emitFile({ type: "asset", fileName: "licenses.json", source });
    },
  };
}

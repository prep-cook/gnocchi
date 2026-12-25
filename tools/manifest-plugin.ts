// Writes dist/manifest.json: the sha256 of every other file in the build, and the server contract
// it was built against (contract/cooker.json).
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Plugin } from "vite";

const readJson = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));

/** Every file under `dir`, as sorted `/`-separated paths relative to it. */
function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => statSync(join(dir, name)).isFile())
    .map((name) => name.replaceAll("\\", "/"))
    .sort();
}

export function manifestPlugin(): Plugin {
  let dir = "";
  return {
    name: "dist-manifest",
    apply: "build",
    configResolved(config) {
      dir = resolve(config.root, config.build.outDir);
    },
    // After the bundle is written; public/ was copied before it.
    writeBundle() {
      const files = Object.fromEntries(
        listFiles(dir)
          .filter((name) => name !== "manifest.json")
          .map((name) => [
            name,
            createHash("sha256")
              .update(readFileSync(join(dir, name)))
              .digest("hex"),
          ]),
      );
      const { name, version } = readJson("../package.json");
      const contract = readJson("../contract/cooker.json");
      const manifest = { name, version, contract, files };
      writeFileSync(join(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
    },
  };
}

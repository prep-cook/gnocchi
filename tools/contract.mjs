// `npm run contract -- <path to a cooker checkout>`: refreshes contract/ from the server's
// repository.
//
//   openapi.json, examples.json  copied from the checkout's api/
//   cooker.json                  the commit and API version they were taken from; its `release`, the
//                                server that scripts/real-check.mjs runs in CI, is kept as it is
//   public-routes.json           the GET routes that need no management key: each
//                                `.route("<path>", get(..))` in routes.rs, and in the file of a route that
//                                has a guard of its own and is merged into it
//
// tools/check-api.mjs compares the dashboard's registry with openapi.json and public-routes.json.
//
// Exit codes: 0 written, 2 cannot read the checkout (nothing is written).
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const contract = fileURLToPath(new URL("../contract/", import.meta.url));
const REPOSITORY = "prep-cook/cooker";
const ROUTES_FILES = [
  "crates/ck-server/src/routes.rs",
  "crates/ck-server/src/net/key_usage.rs",
];

// The server's other routes (the proxy itself) have no dashboard caller and need no registry entry.
function publicServerRoutes(source) {
  const rows = [...source.matchAll(/\.route\(\s*"([^"]+)"\s*,\s*get\(/g)].map((m) => ({
    method: "GET",
    path: m[1],
  }));
  if (!rows.length) throw new Error('no .route("..", get(..)) calls found in the route files');
  return rows;
}

// One route per line, sorted, so a refresh shows in a diff as the routes that changed.
function routeList(rows) {
  const lines = rows.map((r) => `  ${JSON.stringify(r)}`);
  return `[\n${[...new Set(lines)].sort().join(",\n")}\n]\n`;
}

function refresh(checkout) {
  const read = (path) => readFileSync(resolve(checkout, path), "utf8");
  const git = (...args) =>
    execFileSync("git", ["--no-optional-locks", "-C", checkout, ...args], { encoding: "utf8" }).trim();
  const commit = git("rev-parse", "HEAD");
  // cooker.json names a commit, so the files read here must be that commit's.
  const dirty = git("status", "--porcelain", "--", "api", ...ROUTES_FILES);
  if (dirty) throw new Error(`the checkout has uncommitted changes:\n${dirty}`);
  const openapi = read("api/openapi.json");
  const examples = read("api/examples.json");
  const apiVersion = JSON.parse(openapi).info.version;
  const keyless = publicServerRoutes(ROUTES_FILES.map(read).join("\n"));
  const { release } = JSON.parse(readFileSync(`${contract}cooker.json`, "utf8"));
  const source = { repository: REPOSITORY, commit, apiVersion, release };
  const files = {
    "openapi.json": openapi,
    "examples.json": examples,
    "cooker.json": `${JSON.stringify(source, null, 2)}\n`,
    "public-routes.json": routeList(keyless),
  };
  for (const [name, text] of Object.entries(files)) writeFileSync(`${contract}${name}`, text);
  console.log(`contract: ${REPOSITORY} ${commit}, API ${apiVersion}, ${keyless.length} keyless route(s)`);
}

const [checkout] = process.argv.slice(2);
try {
  if (!checkout) throw new Error("usage: npm run contract -- <path to a cooker checkout>");
  refresh(resolve(checkout));
} catch (e) {
  console.error(`contract: ${e.message}`);
  process.exitCode = 2;
}

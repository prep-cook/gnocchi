// Compares the Management API registry (src/lib/api/routes.ts) with the server's routes: the
// /admin/v0 operations of contract/openapi.json, and the authenticated routes of
// contract/legacy-routes.json, those openapi.json does not describe (none today). Fails when the
// registry names a route the server lacks, or the server has a route that is neither in the
// registry nor allowlisted with a reason in tools/api-allowlist.json. The keyless routes in
// `publicRoutes` must each be in the `public` list of legacy-routes.json; the server's other public
// routes (the proxy itself) have no dashboard caller and are not compared. `npm run contract`
// refreshes both contract files.
//
// Exit codes: 0 in step, 1 mismatch, 2 cannot read an input.
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ui = fileURLToPath(new URL("..", import.meta.url));
const legacyFile = fileURLToPath(new URL("../contract/legacy-routes.json", import.meta.url));
const allowFile = fileURLToPath(new URL("./api-allowlist.json", import.meta.url));
const openapiFile = fileURLToPath(new URL("../contract/openapi.json", import.meta.url));
const PREFIX = "/v8/management";
const V0_PREFIX = "/admin/v0";
const VERBS = { get: "GET", post: "POST", put: "PUT", patch: "PATCH", delete: "DELETE" };

class ReadError extends Error {}
const fail = (message) => {
  throw new ReadError(message);
};

const key = (r) =>
  `${r.method} ${r.path.replace(/^(\/admin\/v0\/config\/resources)\/(?:setting|provider|client-key|router)$/, "$1/{kind}")}`;

function documentedRoutes() {
  const { paths } = JSON.parse(readFileSync(openapiFile, "utf8"));
  const rows = Object.entries(paths ?? {}).flatMap(([path, item]) =>
    Object.keys(item)
      .filter((verb) => VERBS[verb])
      .map((verb) => ({ method: VERBS[verb], path })),
  );
  if (!rows.length) fail("openapi.json describes no operation");
  return rows;
}

// The routes `npm run contract` read from the server's source (tools/contract.mjs).
function legacyRoutes() {
  const list = JSON.parse(readFileSync(legacyFile, "utf8"));
  // `routes` is empty once openapi.json describes every authenticated route.
  if (!Array.isArray(list.routes)) fail("legacy-routes.json has no routes");
  if (!Array.isArray(list.public) || !list.public.length) fail("legacy-routes.json has no public");
  return list;
}

function publicProblems(registry, server) {
  const have = new Set(server.map(key));
  const problems = [];
  for (const r of registry) {
    if ([PREFIX, V0_PREFIX].some((prefix) => r.path.startsWith(prefix)))
      problems.push(`publicRoutes: ${r.name} is an authenticated route; move it to routes`);
    else if (!have.has(key(r)))
      problems.push(`publicRoutes: ${r.name} is ${key(r)}, which the server does not route`);
  }
  return problems;
}

function loadAllowlist() {
  const list = JSON.parse(readFileSync(allowFile, "utf8"));
  if (!Array.isArray(list)) fail("api-allowlist.json is not an array");
  for (const line of list)
    if (typeof line?.method !== "string" || typeof line?.path !== "string" || !line?.reason?.trim())
      fail(`api-allowlist.json line without method, path and reason: ${JSON.stringify(line)}`);
  return list;
}

function callerProblems() {
  const problems = [];
  const root = `${ui}src/`;
  for (const file of readdirSync(root, { recursive: true })) {
    if (!/\.tsx?$/.test(file) || file === "lib/api/routes.ts") continue;
    const source = ts.createSourceFile(
      file,
      readFileSync(root + file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    const visit = (node) => {
      if (ts.isSpreadAssignment(node)) {
        const expression = node.expression;
        if (
          (ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)) &&
          ts.isIdentifier(expression.expression) &&
          ["routes", "publicRoutes"].includes(expression.expression.text)
        )
          problems.push(`${file}: do not spread a registered route; pass it unchanged`);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return problems;
}

async function main() {
  let server, registry, allow, publicServer, publicRegistry, problems;
  try {
    const legacy = legacyRoutes();
    server = [...documentedRoutes(), ...legacy.routes];
    publicServer = legacy.public;
    allow = loadAllowlist();
    const table = await import(`${ui}src/lib/api/routes.ts`);
    registry = Object.entries(table.routes).map(([name, r]) => ({ name, ...r }));
    publicRegistry = Object.entries(table.publicRoutes).map(([name, r]) => ({ name, ...r }));
    problems = callerProblems();
  } catch (e) {
    console.error(`check-api: cannot read: ${e.message}`);
    return 2;
  }
  const have = new Set(server.map(key));
  const seen = new Map();
  for (const r of registry) {
    if (seen.has(key(r)))
      problems.push(`registry: ${r.name} and ${seen.get(key(r))} are both ${key(r)}`);
    seen.set(key(r), r.name);
    if (!have.has(key(r)))
      problems.push(`registry: ${r.name} is ${key(r)}, which the server does not route`);
  }
  const allowed = new Set();
  for (const a of allow) {
    if (allowed.has(key(a))) problems.push(`allowlist: ${key(a)} is listed twice`);
    allowed.add(key(a));
    if (!have.has(key(a)))
      problems.push(`allowlist: ${key(a)} is not a server route; remove the line`);
    if (seen.has(key(a)))
      problems.push(
        `allowlist: ${key(a)} is also in the registry as ${seen.get(key(a))}; remove the line`,
      );
  }
  problems.push(...publicProblems(publicRegistry, publicServer));
  for (const r of server)
    if (!seen.has(key(r)) && !allowed.has(key(r)))
      problems.push(`server: ${key(r)} has no registry entry and no allowlist line with a reason`);
  if (problems.length) {
    for (const p of problems) console.error(`check-api: ${p}`);
    return 1;
  }
  console.log(
    `check-api: ${server.length} management/admin routes: ${registry.length} in the registry, ${allow.length} allowlisted; ${publicRegistry.length} keyless route(s) on the server`,
  );
  return 0;
}

process.exitCode = await main();

// Browser stand-ins for what tools/mock/ uses of Node. vite.demo.config.ts puts this file in place
// of node:http, node:fs, node:util and node:crypto. For made-up data only.
import { apiVersionValues } from "../../src/lib/api/openapi.gen.ts";

/** The mock's request listener; fetch.mjs calls it, since a page cannot listen on a port. */
export let handler;
function createServer(listener) {
  handler = listener;
  return { listen() {}, close: (done) => done() };
}
export default { createServer };

/** The mock reads one file, contract/openapi.json, and of it only the API version. */
export const readFileSync = () => JSON.stringify({ info: { version: apiVersionValues[0] } });

/**
 * The options' defaults, with the hand-written accounts, no line per request, and one token for
 * every session: each tab of a demo has a mock of its own, and they share one localStorage.
 */
export function parseArgs({ options }) {
  const defaults = Object.entries(options).map(([name, option]) => [name, option.default]);
  const demo = { scenario: "cases", quiet: true, token: "demo-dashboard-token" };
  return { values: { ...Object.fromEntries(defaults), ...demo } };
}

const isObject = (value) => typeof value === "object" && value !== null;

/** For JSON values, which is all the mock compares. */
export function isDeepStrictEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (!isObject(a) || !isObject(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && isDeepStrictEqual(a[key], b[key]))
  );
}

/** 32 bits of `text` as 8 hex digits: FNV-1a from a start of its own per seed, then mixed. */
function hash32(text, seed) {
  let h = 0x811c9dc5 ^ Math.imul(seed + 1, 0x9e3779b1);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0).toString(16).padStart(8, "0");
}

/**
 * Not SHA-256, and no protection of anything: 64 hex digits that are the same for the same text,
 * for the ids of made-up accounts. The browser's own SHA-256 is asynchronous and needs https.
 */
export const createHash = () => ({
  update: (text) => ({
    digest: () => Array.from({ length: 8 }, (_, seed) => hash32(text, seed)).join(""),
  }),
});

function randomHex(size) {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Hex whatever encoding is asked for: the mock only needs a session id nobody can guess. */
export const randomBytes = (size) => ({ toString: () => randomHex(size) });

/** Without crypto.randomUUID, which a page served over plain http does not have. */
export const randomUUID = () =>
  randomHex(16).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, "$1-$2-4$3-8$4-$5");

const pageBuffer = {
  byteLength: (text) => new TextEncoder().encode(text).length,
  // fetch.mjs hands a body over in one chunk.
  concat: ([bytes]) => ({ toString: () => new TextDecoder().decode(bytes) }),
};
const pageProcess = { on() {}, hrtime: { bigint: () => 0n } };
// vite.demo.config.ts imports these two into the mock alone: a page-wide Buffer or process makes
// libraries take the page for Node.
export { pageBuffer as Buffer, pageProcess as process };

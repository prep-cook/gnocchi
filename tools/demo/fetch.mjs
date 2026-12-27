// Replaces the page's fetch: what the dashboard asks its server for is answered by the mock
// server (tools/mock/server.mjs) inside the page, and every other request goes out as before.
import "../mock/server.mjs";
import { keepToken } from "../../src/lib/keyStore.ts";
import { handler } from "./node.mjs";

// The API sits next to the page, as `base` in src/lib/api/client.ts has it.
const folder = new URL(".", globalThis.location.href);
const SERVED = /^(admin$|admin\/v0\/|v1\/|healthz$)/;
const NO_BODY = [204, 304];
const realFetch = globalThis.fetch;

// A page can neither read Set-Cookie nor send Cookie, so the session cookie is kept here.
let cookie = "";

/** The mock's answer to one request. Its handler answers before it returns. */
function serve(method, url, given, body = new Uint8Array()) {
  // What a browser and a proxy in front of the server would add.
  const address = { host: folder.host, "x-forwarded-proto": folder.protocol.slice(0, -1) };
  const headers = { ...given, ...address, ...(cookie && { cookie }) };
  const headersDistinct = Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [name, [value]]),
  );
  const on = (event, listener) => (event === "data" ? listener(body) : listener());
  const answer = {};
  handler(
    { method, url, headers, headersDistinct, on },
    {
      writeHead: (status, sent) => Object.assign(answer, { status, headers: sent }),
      end: (text) => Object.assign(answer, { body: text }),
    },
  );
  const { "Set-Cookie": set, ...shown } = answer.headers;
  if (set) cookie = /; Max-Age=0(;|$)/.test(set) ? "" : set.split(";")[0];
  return { ...answer, headers: shown };
}

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input, globalThis.location.href);
  const path = url.href.startsWith(folder.href) ? url.pathname.slice(folder.pathname.length) : "";
  if (!SERVED.test(path)) return realFetch(input, init);
  const request = new Request(input, init);
  const sent = new Uint8Array(await request.arrayBuffer());
  request.signal.throwIfAborted();
  const given = Object.fromEntries(request.headers);
  const answer = serve(request.method, `/${path}${url.search}`, given, sent);
  const { status, headers } = answer;
  return new Response(NO_BODY.includes(status) ? null : answer.body, { status, headers });
};

// Signed in with the mock's default key, so the demo opens on the overview.
const opened = serve("POST", "/admin/v0/session", { authorization: "Bearer mock" });
keepToken(JSON.parse(opened.body).dashboard_token);

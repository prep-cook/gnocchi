// The request settings of an account, which the list of accounts leaves out, and proxies as the server
// shows and takes them: a stored password reads `$secret`, and is kept for the same proxy alone.
const MASK = "$secret";
const PROXY = "http://relay:mock-password@proxy.example.invalid:8080";

/** Those of the accounts of `--scenario cases`. */
const CASES = {
  "docs-bot@studio.example": { excluded_models: ["gpt-5-m*"] },
  "night-jobs@studio.example": {
    proxy_url: PROXY,
    prefix: "night",
    headers: { "X-Team": "mock-header-value" },
    excluded_models: ["claude-3-*"],
  },
};

/** Those of the generated accounts. By index, so that no other generated value moves. */
export function generatedSettings(i) {
  if (i % 8 === 1) return { proxy_url: "socks5://127.0.0.1:1080", prefix: "team" };
  if (i % 8 !== 3) return {};
  return {
    proxy_url: PROXY,
    headers: { "X-Team": "mock-header-value" },
    excluded_models: ["claude-3-*"],
  };
}

/** A stored proxy as the server shows it. One with a query, or that is no URL, is hidden whole. */
export function maskedProxy(text) {
  if (!text || /^(direct|none)$/i.test(text)) return text;
  if (!URL.canParse(text)) return MASK;
  const { password, search, hash } = new URL(text);
  if (search || hash) return MASK;
  return password ? text.replace(/:[^:@/]*@/, () => `:${MASK}@`) : text;
}

/** A proxy to be stored, with the password of the `stored` one where it is that one, masked. */
export function resolvedProxy(text, stored) {
  if (typeof text !== "string" || !text.includes(MASK)) return text;
  if (text === maskedProxy(stored)) return stored;
  const detail = "no matching stored proxy password; enter the proxy password again";
  throw Object.assign(new Error(detail), { status: 400, code: "invalid_value" });
}

const storedOf = (a) => a._own ?? CASES[a.email] ?? {};

/** What only the read of a single credential has. */
export function settingsOf(a) {
  const { prefix = null, excluded_models = [], proxy_url = null, headers = {} } = storedOf(a);
  const masked = Object.fromEntries(Object.keys(headers).map((name) => [name, MASK]));
  return { prefix, excluded_models, proxy_url: maskedProxy(proxy_url), headers: masked };
}

/**
 * Writes the settings that `body` names; null removes one, and an empty value a header. Gives the
 * status, code, detail and pointer of a proxy that is refused, one that only the server can turn down
 * among them.
 */
export function writeSettings(a, { headers, ...body }) {
  const own = { ...storedOf(a) };
  try {
    if (String(body.proxy_url).includes(".refused.invalid"))
      return [400, "invalid_body", "proxy_url: this proxy is not allowed", "/proxy_url"];
    if (body.proxy_url) body.proxy_url = resolvedProxy(body.proxy_url, own.proxy_url);
  } catch (error) {
    return [error.status, error.code, error.message, "/proxy_url"];
  }
  for (const name of ["proxy_url", "prefix", "excluded_models"])
    if (name in body) own[name] = body[name] ?? undefined;
  const merged = Object.entries({ ...own.headers, ...headers }).filter(([, value]) => value !== "");
  a._own = { ...own, headers: Object.fromEntries(merged) };
  return undefined;
}

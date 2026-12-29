// What one account serves, and what its provider answers to a test request. The accounts named here
// are of `--scenario cases`; any other succeeds unless it waits or is broken.
import { VERIFY_LINK } from "./antigravityUsage.mjs";

const EXCLUDED = { "docs-bot@studio.example": ["gpt-5-m*"] };
const MUST_VERIFY = "ag-research@studio.example";

/** The request settings that only the read of a single credential has. */
export const settingsOf = ({ email }) => ({
  prefix: null,
  excluded_models: EXCLUDED[email] ?? [],
  proxy_url: null,
  headers: {},
});

const matches = (pattern, name) =>
  new RegExp(`^${pattern.replaceAll(".", "\\.").replaceAll("*", ".*")}$`, "i").test(name);

/**
 * The provider's models, marked where the account's own exclusions, or its provider's where it has
 * none, name them.
 */
export function modelsOf(a, catalog, config) {
  if (a.disabled) return [];
  const own = settingsOf(a).excluded_models;
  const patterns = own.length ? own : (config.oauth?.["excluded-models"]?.[a.provider] ?? []);
  return catalog.map((id) => {
    const excluded = patterns.some((pattern) => matches(pattern, id));
    return { id, excluded, testable: !excluded, owned_by: a.provider, type: a.provider };
  });
}

/** The provider's status and message where it refuses; undefined where it answers. */
function refusalOf(a) {
  if (a.email === MUST_VERIFY) return [403, "Verify your account to continue."];
  const wait = a.cooldowns.find((c) => c.scope === "credential");
  if (wait) return [wait.http_status, a.status_message || "You have reached your usage limit."];
  if (a.status === "error") return [Number.parseInt(a.status_message) || 503, a.status_message];
  return undefined;
}

/**
 * Tests `a` with the model `asked`, or the first of its `models` that can be tested. Gives the
 * `result`, or as `refused` the status, code, detail and pointer of a test that sent nothing.
 */
export function testAccount(a, asked, models) {
  if (a.disabled || /unauthorized/.test(a.status_message))
    return { refused: [409, "credential_unavailable", "the credential is off or signed out"] };
  const testable = models.filter((m) => m.testable).map(({ id }) => id);
  const model = asked || testable[0];
  if (!testable.includes(model))
    return { refused: [400, "invalid_value", "no such text model on this credential", "/model"] };
  const [status, message] = refusalOf(a) ?? [200];
  a.verification_url = a.email === MUST_VERIFY ? VERIFY_LINK : null;
  if (a.verification_url) a.status_message = message;
  return {
    result: {
      ok: !message,
      model,
      status,
      latency_ms: 600 + (a.size % 1800),
      error: message ? { code: "upstream_error", message } : null,
      verification_url: a.verification_url,
    },
  };
}

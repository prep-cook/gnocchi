// The requests that read an Antigravity account's plan and limits.
import {
  bucketsOf,
  hasGemini,
  merged,
  projectOf,
  tierName,
  verificationOf,
  type Bucket,
} from "./antigravityUsage.ts";
import { ConnectionError } from "./api/client.ts";
import type { Credential } from "./api/credentials.ts";
import type { Data } from "./json.ts";
import { ask, ProviderRefusal } from "./providerRequest.ts";

const HOST = "https://cloudcode-pa.googleapis.com";
const DAILY_HOST = "https://daily-cloudcode-pa.googleapis.com";
// As the server's own loadCodeAssist, with the version it falls back to.
const header = {
  Authorization: "Bearer $TOKEN$",
  Accept: "*/*",
  "Content-Type": "application/json",
  "User-Agent": "antigravity/hub/2.23.0 darwin/arm64",
};

const post = (a: Credential, host: string, method: string, body: Data) =>
  ask(a, { method: "POST", url: `${host}/v1internal:${method}`, header, body });

/** The account must be verified, or the session is another one by now: no host answers more. */
const endsCheck = (error: unknown) =>
  error instanceof ProviderRefusal
    ? error.status === 403 && !!verificationOf(error.body)
    : error instanceof ConnectionError && error.reason === "session-changed";

/** The daily host can leave out the Gemini models, or fail; then the other one is asked too. */
async function readBuckets(a: Credential, project: string): Promise<Bucket[]> {
  const read = async (host: string) =>
    bucketsOf(await post(a, host, "retrieveUserQuotaSummary", { project }));
  const daily = await read(DAILY_HOST).catch((error: unknown) => {
    if (endsCheck(error)) throw error;
    return [];
  });
  if (hasGemini(daily)) return daily;
  const more = await read(HOST).catch((error: unknown) => {
    if (!daily.length || endsCheck(error)) throw error;
    return [];
  });
  return merged(daily, more);
}

export async function readAntigravity(a: Credential) {
  const account = await post(a, HOST, "loadCodeAssist", { metadata: { ideType: "ANTIGRAVITY" } });
  const project = projectOf(account);
  const buckets = project ? await readBuckets(a, project) : [];
  return { windows: buckets.map(({ window }) => window), usage: { plan: tierName(account) } };
}

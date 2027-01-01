// Where an account's limits are read: of Codex and Claude a check asks the provider, one request
// after another; of any other account the server asks, by itself after use or for a check, and the
// credential list tells them. A part that a later answer of Codex or Claude does not tell is left
// out: only their first decides whether the check failed.
import type { AccountUsage } from "./accountUsage.ts";
import { available } from "./api/client.ts";
import { fetchQuota, type Credential } from "./api/credentials.ts";
import { routes } from "./api/routes.ts";
import { readClaudeResets, readClaudeUsage, readProfile } from "./claudeResets.ts";
import { claudePlan, organizationOf } from "./claudeUsage.ts";
import { listCodexResets, readCodexUsage, readSubscriptionEnd } from "./codexCredits.ts";
import { codexUsage } from "./codexUsage.ts";
import { provider } from "./credentials.ts";
import { quotaWindows, reportedWindows, type Window } from "./quotaWindows.ts";

/** `at`: when the windows were read. */
type Read = { at: number; windows: Window[]; usage?: AccountUsage };

const orNothing = <T>(part: Promise<T>) => part.catch(() => undefined);

async function readCodex(a: Credential): Promise<Read> {
  const payload = await readCodexUsage(a);
  const read = { at: Date.now(), windows: quotaWindows("codex", payload) };
  const usage = codexUsage(payload);
  const subscribedUntil = await orNothing(readSubscriptionEnd(a));
  // A list that cannot be read leaves the number of resets standing.
  const list = usage.resets ? await orNothing(listCodexResets(a)) : undefined;
  return { ...read, usage: { ...usage, subscribedUntil, list } };
}

async function readClaude(a: Credential): Promise<Read> {
  const payload = await readClaudeUsage(a);
  const read = { at: Date.now(), windows: quotaWindows("claude", payload) };
  const profile = await orNothing(readProfile(a));
  if (!profile) return { ...read, usage: {} };
  const organization = organizationOf(profile);
  // Without its organization no reset could be used.
  const resets = organization ? await orNothing(readClaudeResets(a)) : undefined;
  return { ...read, usage: { plan: claudePlan(profile), organization, ...resets } };
}

const readers = new Map([
  ["claude", readClaude],
  ["codex", readCodex],
]);

/** What the list says of an account whose limits the server reads; undefined before the first. */
export function reportedReading(a: Credential): Read | undefined {
  const quota = a.reported_quota;
  if (!quota || readers.has(provider(a))) return undefined;
  return {
    at: Date.parse(quota.observed_at ?? "") || 0,
    windows: reportedWindows(provider(a), quota),
    usage: { plan: quota.subscription?.plan },
  };
}

/** The limits can be read, and this server offers the route that a check needs. */
export const hasUsage = (a: Credential) =>
  readers.has(provider(a))
    ? available(routes.callProvider)
    : !!a.supports_quota && available(routes.fetchQuota);

/** Reads the limits now; undefined where the server did, as the list then tells them. */
export async function readUsage(a: Credential): Promise<Read | undefined> {
  const read = readers.get(provider(a));
  if (read) return read(a);
  await fetchQuota(a.id);
  return undefined;
}

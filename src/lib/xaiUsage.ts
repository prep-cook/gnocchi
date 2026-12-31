// The requests that read an xAI account's limits and plan, and what their answers say.
import { dataOf, textOf } from "./accountUsage.ts";
import { ApiError } from "./api/client.ts";
import type { Credential } from "./api/credentials.ts";
import { equal } from "./compare.ts";
import type { Data } from "./json.ts";
import { ask, ProviderRefusal } from "./providerRequest.ts";
import { percent, type Window } from "./quotaWindows.ts";

const API = "https://cli-chat-proxy.grok.com/v1";
const VERSION = "1.0.122";
const header = {
  Authorization: "Bearer $TOKEN$",
  Accept: "application/json",
  "x-xai-token-auth": "xai-grok-cli",
  "x-grok-client-version": VERSION,
  "User-Agent": `xai-grok-workspace/${VERSION}`,
};

const read = (a: Credential, path: string) => ask(a, { url: `${API}/${path}`, header });

/** The limit of the current period, from the answer about credits. */
function creditsWindow({ config }: Data): Window | undefined {
  const period = dataOf(dataOf(config)?.currentPeriod);
  const used = percent(dataOf(config)?.creditUsagePercent);
  if (!period && used === null) return undefined;
  const isMonthly = textOf(period?.type).toUpperCase().includes("MONTHLY");
  // Only the period's own end: the billing period runs on another clock.
  const reset = textOf(period?.end);
  const label: Window["label"] = { name: isMonthly ? "monthlyLimit" : "weeklyLimit" };
  return { label, used, reset };
}

/** An amount of US cents, bare or as `{ val }`. */
function centsOf(value: unknown) {
  const amount = dataOf(value)?.val ?? value;
  return typeof amount === "number" ? amount : undefined;
}

const usd = (cents: number) => ({ amount: cents / 100, currency: "USD" });

/** The month's spend limit, where there is one. */
function spendWindow({ config }: Data): Window | undefined {
  const limit = centsOf(dataOf(config)?.monthlyLimit);
  if (limit === undefined || limit <= 0) return undefined;
  const spent = centsOf(dataOf(config)?.used);
  const window: Window = {
    label: { name: "monthlyLimit" },
    used: spent === undefined ? null : percent((spent / limit) * 100),
    reset: textOf(dataOf(config)?.billingPeriodEnd),
  };
  if (spent === undefined) return window;
  return { ...window, extra: { spent: usd(spent), limit: usd(limit) } };
}

/** Both answers' windows, never two of one name: then the one with the money stays. */
export function xaiWindows(credits: Data, billing: Data): Window[] {
  const period = creditsWindow(credits);
  const spend = spendWindow(billing);
  if (period && spend && equal(period.label, spend.label)) return [spend.extra ? spend : period];
  return [period, spend].filter((window) => window !== undefined);
}

/** Whether a 403 is about the token. xAI also answers 403 where an account may not read its bill. */
export const isTokenRefusal = (body: string) =>
  /bad-credentials|access token could not be validated/i.test(body);

/** What refused a request, xAI or this server; an ended session or a lost connection ends the check. */
function refusalOf(error: unknown) {
  if (error instanceof ProviderRefusal || error instanceof ApiError) return error;
  throw error;
}

/** One billing answer is enough; where both are refused, the check fails with the first refusal. */
async function readWindows(a: Credential) {
  const credits = await read(a, "billing?format=credits").catch(refusalOf);
  const billing = await read(a, "billing").catch(refusalOf);
  if (!(credits instanceof Error))
    return xaiWindows(credits, billing instanceof Error ? {} : billing);
  if (billing instanceof Error) throw credits;
  return xaiWindows({}, billing);
}

/** The plan's own name, as a row has room for: "Heavy" for "SuperGrok Heavy". */
const planOf = (name: unknown) => textOf(name).replace(/^SuperGrok (?=\S)/i, "");

async function readPlan(a: Credential) {
  const settings = await read(a, "settings").catch(refusalOf);
  const named = settings instanceof Error ? "" : planOf(settings.subscription_tier_display);
  if (named) return named;
  const user = await read(a, "user?include=subscription");
  return planOf(user.subscriptionTier) || undefined;
}

export async function readXaiUsage(a: Credential) {
  const windows = await readWindows(a);
  const at = Date.now();
  // A plan that cannot be read leaves the limits standing.
  return { at, windows, usage: { plan: await readPlan(a).catch(() => undefined) } };
}

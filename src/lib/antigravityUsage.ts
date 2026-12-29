// What Google's answers say of an Antigravity account: its project and plan, its limits by model
// group, and whether the account must be verified first. Names come in camelCase or snake_case.
import { dataOf, listOf, textOf } from "./accountUsage.ts";
import type { Data } from "./json.ts";
import { percent, type Window, type WindowLabel } from "./quotaWindows.ts";

const snake = (name: string) => name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
const field = (data: Data | undefined, name: string) => data?.[name] ?? data?.[snake(name)];

/** The project that the limits are asked for; "" where the answer names none. */
export function projectOf(answer: Data) {
  const project = field(answer, "cloudaicompanionProject");
  return textOf(project) || textOf(dataOf(project)?.id);
}

/** The paid tier where the account has one, else the current one. */
export function tierName(answer: Data): string | undefined {
  const paid = dataOf(field(answer, "paidTier"));
  const tier = textOf(paid?.id) ? paid : dataOf(field(answer, "currentTier"));
  return textOf(tier?.name) || textOf(tier?.id) || undefined;
}

export type Bucket = { id: string; window: Window };

// Google names these in English whatever the page's language, so the page has its own words for them.
const labels = new Map<string, WindowLabel>([
  ["5h", { name: "fiveHourLimit" }],
  ["five_hour", { name: "fiveHourLimit" }],
  ["daily", { name: "daily" }],
  ["weekly", { name: "weeklyLimit" }],
  ["7d", { name: "weeklyLimit" }],
]);
/** A name that says the length alone, or nothing. Any other tells apart windows of one length. */
const LENGTH_ONLY = /^((5|five)[- ]hour|daily|weekly|(7|seven)[- ]day)?( ?limit)?$/i;
const groupNames = new Map<string, Window["group"]>([
  ["Gemini models", { name: "geminiModels" }],
  ["Claude and GPT models", { name: "claudeGptModels" }],
]);

/** One window for each bucket, under its group's name. One without a number stays without. */
export function bucketsOf(answer: Data): Bucket[] {
  return listOf(answer.groups).flatMap((each) => {
    const data = dataOf(each);
    const name = textOf(field(data, "displayName"));
    const group = groupNames.get(name) ?? name;
    return listOf(data?.buckets).flatMap((item) => {
      const bucket = dataOf(item);
      const id = textOf(field(bucket, "bucketId"));
      if (!id) return [];
      const length = textOf(bucket?.window);
      const name = textOf(field(bucket, "displayName"));
      const known = LENGTH_ONLY.test(name) && labels.get(length);
      const label = known || { text: name || length || id };
      const left = field(bucket, "remainingFraction");
      const used = typeof left === "number" ? percent(100 - left * 100) : null;
      const reset = textOf(field(bucket, "resetTime"));
      return [{ id, window: { label, used, reset, ...(group && { group }) } }];
    });
  });
}

export const hasGemini = (buckets: Bucket[]) => buckets.some(({ id }) => id.startsWith("gemini-"));

/** `buckets` with those of `more` that they do not hold. */
export const merged = (buckets: Bucket[], more: Bucket[]) => [
  ...buckets,
  ...more.filter(({ id }) => !buckets.some((known) => known.id === id)),
];

/** `link` where it leads to Google's sign-in; no other may lead the operator away from here. */
export const googleLink = (link: unknown) =>
  textOf(link).startsWith("https://accounts.google.com/") ? textOf(link) : undefined;

/** Whether the body of a 403 asks to verify the account, with the page to do it on. */
export function verificationOf(body: string): { link?: string } | undefined {
  let answer: Data | undefined;
  try {
    answer = dataOf(JSON.parse(body));
  } catch {
    return undefined;
  }
  const details = listOf(dataOf(answer?.error)?.details).map(dataOf);
  const links = details.map((detail) => {
    const metadata = dataOf(detail?.metadata);
    return textOf(metadata?.validation_url) || textOf(metadata?.validationUrl);
  });
  const isAsked = details.some((detail) => detail?.reason === "VALIDATION_REQUIRED");
  if (!isAsked && !links.some(Boolean)) return undefined;
  return { link: links.map(googleLink).find(Boolean) };
}

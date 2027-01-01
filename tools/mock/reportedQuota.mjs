// The limits that the server itself asks some providers for: what the credential list says of an
// account, and what `/quota/fetch` answers. The accounts named here are of `--scenario cases`.
const HOUR = 3_600_000;
export const VERIFY_LINK = "https://accounts.google.com/verify?case=ag-research";

/** Percent left where a number is, `plan`, and in dollars what is spent of a month's limit. */
const CASES = {
  "ag-main@studio.example": { plan: "Google AI Pro", left: [82, 46, 100] },
  "ag-second@workshop.example": { plan: "Antigravity", left: [82, 46, 100] },
  "grok-eval@studio.example": { plan: "SuperGrok", left: [62], money: [41.2, 150] },
  "grok-02@workshop.example": { plan: "Heavy", left: [9], money: [1204.5, 1500] },
  "kimi-long-context@studio.example": { left: [64, 71] },
  "kimi-02@workshop.example": { left: [38, 85] },
  "kimi-global@studio.example": { left: [58, 80] },
};

/** The code, the detail and the link of a check that fails. */
const FAILURES = {
  "ag-research@studio.example": [
    "quota.verification_required",
    "the provider wants the account verified",
    VERIFY_LINK,
  ],
  "ag-second@workshop.example": ["quota.probe_failed", "the provider could not be reached"],
  "grok-02@workshop.example": ["quota.token_refused", "the provider refused the token"],
  "kimi-02@workshop.example": ["quota.provider_status", "provider returned HTTP 503"],
};
export const quotaFailure = (a) => FAILURES[a.email];

const named = (display_name, ...buckets) => ({
  display_name,
  buckets: buckets.map((b) => ({ description: "", ...b })),
});
const SHORT = { name: "Five Hour Limit Remaining", window: "five_hour" };
const WEEK = { name: "Weekly Limit Remaining", window: "weekly" };
const GROUPS = {
  antigravity: ([short, week, other], at) => [
    named(
      "Gemini Models",
      { id: "gemini-5h", ...SHORT, ...at(short, 3.2) },
      { id: "gemini-weekly", ...WEEK, ...at(week, 91) },
    ),
    named(
      "Claude and GPT models",
      { id: "3p-5h", ...SHORT, ...at(other, 5) },
      { id: "3p-weekly", ...WEEK, ...at(undefined, 40) },
    ),
  ],
  xai: ([week], at, money) => {
    const credits = { id: "credits", window: "weekly", ...at(week, 72) };
    if (!money) return [named("", credits)];
    const [spent, limit] = money;
    const month = { spent, limit, currency: "USD", ...at(100 * (1 - spent / limit), 288) };
    return [named("", credits, { id: "spend", window: "monthly", ...month })];
  },
  kimi: ([short, week], at) => [
    named(
      "",
      { id: "5h_window", name: "5h window", window: "5h_window", ...at(short, 2) },
      { id: "weekly", name: "weekly", window: "weekly", ...at(week, 80) },
    ),
  ],
};
GROUPS["kimi-ai"] = GROUPS.kimi;
export const readsQuota = (a) => Object.hasOwn(GROUPS, a.provider);

function documentOf(a, { plan, left, money }, now) {
  const at = (percent, hours) => ({
    ...(percent !== undefined && { remaining_fraction: percent / 100 }),
    reset_time: new Date(now + hours * HOUR).toISOString(),
  });
  return {
    observed_at: new Date(now).toISOString(),
    server_time_offset_ms: 0,
    summary: [],
    ...(plan && { subscription: { plan, tier_id: "", tier_name: "" } }),
    groups: GROUPS[a.provider](left, at, money),
  };
}

const reads = new WeakMap();

/** Reads the limits as of `now`: each time 3 points less are left than before. */
export function readQuota(a, now) {
  const count = reads.get(a) ?? 0;
  reads.set(a, count + 1);
  const known = CASES[a.email] ?? { left: [90, 70, 50] };
  const left = known.left.map((percent) => Math.max(0, percent - 3 * count));
  a.reported_quota = documentOf(a, { ...known, left }, now);
  return a.reported_quota;
}

/** What the list says at the start; `i` varies the numbers of an account that is not named here. */
export function reportAtStart(a, i, now) {
  if (!readsQuota(a) || a.disabled) return;
  if (CASES[a.email]) readQuota(a, now - 4 * 60_000);
  else if (!FAILURES[a.email])
    a.reported_quota = documentOf(a, { left: [37, 53, 71].map((n) => (i * n) % 101) }, now);
}

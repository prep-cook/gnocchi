// What the provider answers about an xAI account's limits and plan. Amounts are US cents.
const DAY = 86_400_000;
const EVAL = { plan: "SuperGrok", week: 38, spent: 4120, limit: 15_000 };
// Any account that is not named here answers as grok-eval@studio.example does.
const CASES = {
  "grok-02@workshop.example": { plan: "SuperGrok Heavy", week: 91, spent: 120_450, limit: 150_000 },
};

const startedAt = Date.now();
const iso = (days) => new Date(startedAt + days * DAY).toISOString();

/** The status and body for a probe of `account`; null for one that asks another provider. */
export function xaiAnswer({ email }, { url }) {
  const at = URL.parse(url);
  if (at?.hostname !== "cli-chat-proxy.grok.com") return null;
  const { plan, week, spent, limit } = CASES[email] ?? EVAL;
  switch (at.pathname + at.search) {
    case "/v1/billing?format=credits": {
      const currentPeriod = { type: "USAGE_PERIOD_TYPE_WEEKLY", start: iso(-4), end: iso(3) };
      return [200, { config: { currentPeriod, creditUsagePercent: week } }];
    }
    case "/v1/billing": {
      const period = { billingPeriodStart: iso(-18), billingPeriodEnd: iso(12) };
      return [200, { config: { monthlyLimit: { val: limit }, used: { val: spent }, ...period } }];
    }
    case "/v1/settings":
      return [200, { subscription_tier_display: plan }];
    case "/v1/user?include=subscription":
      return [200, { subscriptionTier: plan }];
    default:
      return [404, { error: "not found" }];
  }
}

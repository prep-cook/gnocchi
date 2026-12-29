// What the provider answers about a Codex account's limits, credits, usage resets and subscription. The
// accounts named here are of `--scenario cases`, one for each case the page tells apart; any other has
// the main limits alone.
const DAY = 86_400_000;
const RESETS = "/backend-api/wham/rate-limit-reset-credits";
const SETTING = "can_consume_personal_credits_chatpass";

// used: percent of the session and the week; resets: days until each expires, null for never; paid:
// days until the subscription ends; more: percent of the limits of code review and of one model
const CASES = {
  "dev-primary@studio.example": {
    used: [34, 100],
    balance: "4555.6345582500",
    paid: 23,
    more: [12, 100],
  },
  // A further limit is used up, the main ones are not.
  "docs-bot@studio.example": { used: [51, 39], isUnlimited: true, paid: 40, more: [12, 100] },
  // Its cooldown on the server outlasts the reset.
  "jonas.k@workshop.example": { used: [100, 82], balance: "0", resets: [9] },
  "amelie@studio.example": { used: [77, 45], balance: "120.5000000000", resets: [21, 6, null] },
  // The answer to its reset is lost after the reset was carried out.
  "tomas@workshop.example": { used: [29, 96], resets: [12], losesAnswer: true },
  // Its provider does not say how many resets there are.
  "contractor-b@partner.example": { used: [5, 18], hasNoSetting: true, hasNoResetCount: true },
};

const iso = (t) => new Date(t).toISOString();
const startedAt = Date.now();
const states = new Map();
/** The request that used each reset, by the reset's id. */
const requests = new Map();

function stateOf({ auth_index, email }) {
  const known = states.get(auth_index);
  if (known) return known;
  const { resets = [], ...rest } = CASES[email] ?? {};
  const state = {
    ...rest,
    resets: resets.map((days, i) => ({
      id: `reset-${auth_index}-${i + 1}`,
      reset_type: "rate_limit",
      status: "available",
      granted_at: iso(startedAt - 3 * DAY),
      expires_at: days === null ? null : iso(startedAt + days * DAY),
      title: "Usage reset",
      description: "",
    })),
  };
  states.set(auth_index, state);
  return state;
}

const availableOf = (state) => state.resets.filter((reset) => reset.status === "available");

function usageOf(state, { rate_limit: { primary_window, secondary_window } }) {
  const used = state.used ?? [primary_window.used_percent, secondary_window.used_percent];
  const isFull = used.some((percent) => percent >= 100);
  const balance = state.balance ?? null;
  const available_count = availableOf(state).length;
  return {
    rate_limit: {
      allowed: !isFull,
      limit_reached: isFull,
      primary_window: { ...primary_window, used_percent: used[0] },
      secondary_window: { ...secondary_window, used_percent: used[1] },
    },
    credits: {
      has_credits: !!state.isUnlimited || Number(balance) > 0,
      unlimited: !!state.isUnlimited,
      overage_limit_reached: false,
      balance,
    },
    spend_control: { reached: false, individual_limit: null },
    ...(!state.hasNoResetCount && {
      rate_limit_reset_credits: { available_count, applicable_available_count: available_count },
    }),
    ...furtherOf(state, secondary_window),
  };
}

function furtherOf({ more: [review, model] = [] }, week) {
  if (review === undefined) return { code_review_rate_limit: null, additional_rate_limits: null };
  const limit = (used_percent) => ({
    primary_window: { ...week, used_percent },
    secondary_window: null,
  });
  return {
    code_review_rate_limit: limit(review),
    additional_rate_limits: [
      { limit_name: "gpt-5-codex-mini", metered_feature: "codex_mini", rate_limit: limit(model) },
    ],
  };
}

/** Each request id uses one reset at most, however often it is sent. */
function consume(state, { redeem_request_id, credit_id }) {
  if (requests.get(credit_id) === redeem_request_id) return [200, { code: "already_redeemed" }];
  const reset = availableOf(state).find(({ id }) => id === credit_id);
  if (!reset) return [200, { code: "no_credit" }];
  if (state.used.every((percent) => percent === 0)) return [200, { code: "nothing_to_reset" }];
  requests.set(credit_id, redeem_request_id);
  reset.status = "redeemed";
  state.used = [0, 0];
  return state.losesAnswer ? [504, {}] : [200, { code: "reset" }];
}

/**
 * The status and body for a probe of `account`; null for one that asks another provider. `usage`
 * makes the windows of an account without a case.
 */
export function codexAnswer(account, { method, url, data }, usage) {
  const at = URL.parse(url);
  if (at?.hostname !== "chatgpt.com") return null;
  const state = stateOf(account);
  switch (`${method} ${at.pathname}`) {
    case "GET /backend-api/wham/usage":
      return [200, usageOf(state, usage())];
    case "GET /backend-api/subscriptions":
      if (state.paid === undefined) return [403, { detail: "Forbidden" }];
      return [200, { active_until: iso(startedAt + state.paid * DAY) }];
    case `GET ${RESETS}`:
      return [200, { available_count: availableOf(state).length, credits: state.resets }];
    case `POST ${RESETS}/consume`:
      return consume(state, JSON.parse(data));
    case "PATCH /backend-api/settings/account_user_setting":
      if (state.hasNoSetting) return [404, { detail: "Not Found" }];
      return [200, { [SETTING]: at.searchParams.get("value") === "true" }];
    default:
      return [404, { detail: "Not Found" }];
  }
}

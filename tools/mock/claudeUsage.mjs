// What the provider answers about a Claude account's usage, plan and usage resets. The accounts named
// here are of `--scenario cases`, one for each case the page tells apart; any other is on Pro and has
// no resets.
const DAY = 86_400_000;
const HOUR = 3_600_000;

// used: percent of the session and the week; grants: days until each expires
const CASES = {
  // Its cooldown on the server outlasts the reset.
  "build-agents@studio.example": { used: [100, 64], tier: "default_claude_max_20x", grants: [9] },
  // The provider sees no used limit, whatever its usage says.
  "review@studio.example": {
    used: [43, 100],
    isTeam: true,
    grants: [21, 6],
    result: "not_limited",
  },
  // Its reset waits for a used-up limit.
  "maya.lindqvist@studio.example": { used: [93, 41], tier: "default_claude_max_5x", grants: [12] },
  // The answer to its reset is lost after the reset was carried out.
  "oskar@studio.example": { used: [62, 55], grants: [30], isAnyTime: true, losesAnswer: true },
  "night-jobs@studio.example": { used: [48, 72], hasNoProfile: true },
  // A profile and an answer about resets in a shape nobody knows.
  "li.weiming@workshop.example": { used: [22, 61], isForeign: true },
  "sandbox-01@workshop.example": { used: [8, 12], isFree: true },
};

const iso = (t) => new Date(t).toISOString();
const startedAt = Date.now();
const states = new Map();

function stateOf({ auth_index, email }) {
  const known = states.get(auth_index);
  if (known) return known;
  const { grants = [], ...rest } = CASES[email] ?? {};
  const state = {
    ...rest,
    organization: `00000000-0000-4000-8000-${auth_index.slice(-12)}`,
    // By id as the provider's own, which are the same for every account.
    grants: grants.map((days, i) => ({
      id: `grant-${i + 1}`,
      left: 1,
      end: startedAt + days * DAY,
    })),
  };
  states.set(auth_index, state);
  return state;
}

function usageOf(state, usage) {
  if (!state.used) return usage();
  const [session, week] = state.used;
  const bucket = (utilization, hours) => ({
    utilization,
    resets_at: iso(Date.now() + hours * HOUR),
  });
  return { five_hour: bucket(session, 2.3), seven_day: bucket(week, 76) };
}

function profileOf(state) {
  if (state.isForeign) return { account: "unknown", organization: [] };
  return {
    account: { has_claude_max: !!state.tier, has_claude_pro: !state.tier && !state.isFree },
    organization: {
      uuid: state.organization,
      organization_type: state.isTeam ? "claude_team" : "claude_pro",
      subscription_status: state.isFree ? null : "active",
      rate_limit_tier: state.tier ?? "default_claude_ai",
    },
  };
}

const isAtLimit = (state) => !!state.used?.some((percent) => percent >= 100);

function programOf(state) {
  if (!state.grants.length)
    return { eligible: false, ineligible_reason: "not_offered", at_limit: false, grants: [] };
  return {
    eligible: true,
    ineligible_reason: null,
    at_limit: isAtLimit(state),
    next_grant_id: state.grants.find((grant) => grant.left)?.id ?? null,
    grants: state.grants.map(({ id, left, end }) => ({
      id,
      label: "Usage reset",
      resets_total: 1,
      resets_left: left,
      starts_at: iso(startedAt - 3 * DAY),
      ends_at: iso(end),
      clears: ["five_hour", "seven_day"],
      paused: false,
      usable_now: left > 0 && (state.isAnyTime || isAtLimit(state)),
      use_requires_limit: !state.isAnyTime,
      percent_used: {},
      gives_back_weekly: true,
    })),
  };
}

/** Each grant is used once, however often its request is sent. */
function redeem(state, { grant_id }) {
  const grant = state.grants.find(({ id }) => id === grant_id);
  if (!grant) return [200, { result: "unavailable" }];
  if (!grant.left) return [200, { result: "already_used" }];
  if (state.result) return [200, { result: state.result }];
  grant.left = 0;
  state.used = [0, 0];
  return state.losesAnswer ? [504, {}] : [200, { result: "reset" }];
}

/**
 * The status and body for a probe of `account`; null for one that asks another provider. `usage`
 * makes the windows of an account without a case.
 */
export function claudeAnswer(account, { method, url, data }, usage) {
  const at = URL.parse(url);
  if (at?.hostname !== "api.anthropic.com") return null;
  const state = stateOf(account);
  switch (`${method} ${at.pathname}`) {
    case "GET /api/oauth/usage":
      if (!at.searchParams.has("cedar_ember")) return [200, usageOf(state, usage)];
      return [200, { cedar_ember: state.isForeign ? "later" : programOf(state) }];
    case "GET /api/oauth/profile":
      return state.hasNoProfile ? [403, { error: { type: "forbidden" } }] : [200, profileOf(state)];
    case `POST /api/organizations/${state.organization}/reset_rate_limits`:
      return redeem(state, JSON.parse(data));
    default:
      return [404, { error: { type: "not_found_error" } }];
  }
}

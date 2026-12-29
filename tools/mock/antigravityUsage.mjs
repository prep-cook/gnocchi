// What Google answers about an Antigravity account's plan and limits. The accounts named here are of
// `--scenario cases`; any other answers as the first one does.
const HOUR = 3_600_000;
const DAILY = "daily-cloudcode-pa.googleapis.com";
const HOSTS = [DAILY, "cloudcode-pa.googleapis.com"];

const CASES = {
  "ag-main@studio.example": {},
  // Free; the daily host leaves out the Gemini models, and names come in snake_case.
  "ag-second@workshop.example": { isFree: true, isSplit: true },
  "ag-research@studio.example": { mustVerify: true },
};

const iso = (t) => new Date(t).toISOString();

// group, its models, and of each window: id, name, percent left (null: not told), hours to its reset
const GROUPS = [
  [
    "Gemini models",
    "Gemini 3 Pro, Gemini 3 Flash",
    [
      ["gemini-5h", "5-hour limit", 0.82, 3.2],
      ["gemini-weekly", "Weekly limit", 0.46, 91],
    ],
  ],
  [
    "Claude and GPT models",
    "Claude Sonnet, Claude Opus, GPT-OSS",
    [
      ["3p-5h", "5-hour limit", 1, 5],
      ["3p-weekly", "Weekly limit", null, 40],
    ],
  ],
];

const snakeCase = (value) =>
  JSON.parse(
    JSON.stringify(value).replace(/"(\w+)":/g, (key) =>
      key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
    ),
  );

function summaryOf({ isSplit }, host) {
  const groups = isSplit && host === DAILY ? GROUPS.slice(1) : GROUPS;
  const answer = {
    groups: groups.map(([displayName, description, buckets]) => ({
      displayName,
      description,
      buckets: buckets.map(([bucketId, name, left, hours]) => ({
        bucketId,
        displayName: name,
        window: bucketId.endsWith("5h") ? "5h" : "weekly",
        ...(left !== null && { remainingFraction: left }),
        resetTime: iso(Date.now() + hours * HOUR),
      })),
    })),
  };
  return isSplit ? snakeCase(answer) : answer;
}

const accountOf = ({ isFree }) => ({
  cloudaicompanionProject: "mock-project-402117",
  currentTier: { id: "free-tier", name: "Antigravity" },
  ...(!isFree && { paidTier: { id: "g1-pro-tier", name: "Google AI Pro" } }),
});

export const VERIFY_LINK = "https://accounts.google.com/signin/continue?mock=1";

const VERIFY = {
  error: {
    code: 403,
    message: "Verify your account to continue.",
    status: "PERMISSION_DENIED",
    details: [
      {
        "@type": "type.googleapis.com/google.rpc.ErrorInfo",
        reason: "VALIDATION_REQUIRED",
        domain: "cloudcode-pa.googleapis.com",
        metadata: { validation_url: VERIFY_LINK },
      },
    ],
  },
};

/** The status and body for a probe of `account`; null for one that asks another provider. */
export function antigravityAnswer({ email }, { method, url, data }) {
  const at = URL.parse(url);
  if (!HOSTS.includes(at?.hostname)) return null;
  const state = CASES[email] ?? {};
  if (state.mustVerify) return [403, VERIFY];
  switch (`${method} ${at.pathname}`) {
    case "POST /v1internal:loadCodeAssist":
      return [200, accountOf(state)];
    case "POST /v1internal:retrieveUserQuotaSummary":
      if (!JSON.parse(data).project) return [400, { error: { code: 400 } }];
      return [200, summaryOf(state, at.hostname)];
    default:
      return [404, { error: { code: 404 } }];
  }
}

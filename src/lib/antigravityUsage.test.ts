import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  bucketsOf,
  hasGemini,
  merged,
  projectOf,
  tierName,
  verificationOf,
} from "./antigravityUsage.ts";

test("the project and the paid tier are read in either spelling, and stay unknown", () => {
  const free = { id: "free-tier", name: "Antigravity" };
  assert.equal(projectOf({ cloudaicompanionProject: "p" }), "p");
  assert.equal(projectOf({ cloudaicompanion_project: { id: "p" } }), "p");
  assert.equal(projectOf({ cloudaicompanionProject: 7 }), "");
  const paid = { id: "g1", name: "Google AI Pro" };
  assert.equal(tierName({ currentTier: free, paidTier: paid }), "Google AI Pro");
  assert.equal(tierName({ current_tier: free, paid_tier: { name: "no id" } }), "Antigravity");
  assert.equal(tierName({ currentTier: { id: "free-tier" } }), "free-tier");
  assert.equal(tierName({}), undefined);
});

test("each bucket is a window under its group's name, in either spelling", () => {
  const reset = "2027-01-01T00:00:00Z";
  const five = { bucketId: "gemini-5h", displayName: "5-hour limit", remainingFraction: 0.82 };
  const week = { bucket_id: "gemini-weekly", window: "weekly", remaining_fraction: 0 };
  const groups = [
    { displayName: "Image models", buckets: [{ ...five, resetTime: reset }] },
    { display_name: "Image models", buckets: [{ ...week, reset_time: reset }] },
  ];
  assert.deepEqual(
    bucketsOf({ groups }).map(({ window }) => window),
    [
      { label: { text: "5-hour limit" }, used: 18, reset, group: "Image models" },
      { label: { name: "weeklyLimit" }, used: 100, reset, group: "Image models" },
    ],
  );
});

test("a known length and a known group have the page's words, any other the provider's text", () => {
  const read = (displayName: string, window: string, name = "") => {
    const buckets = [{ bucketId: "b", displayName: name, window }];
    const [bucket] = bucketsOf({ groups: [{ displayName, buckets }] });
    return [bucket.window.group, bucket.window.label];
  };
  const gemini = { name: "geminiModels" };
  const others = { name: "claudeGptModels" };
  const five = { name: "fiveHourLimit" };
  const week = { name: "weeklyLimit" };
  assert.deepEqual(read("Gemini models", "5h", "5-hour limit"), [gemini, five]);
  assert.deepEqual(read("Gemini models", "five_hour"), [gemini, five]);
  assert.deepEqual(read("Claude and GPT models", "7d", "Weekly limit"), [others, week]);
  assert.deepEqual(read("Claude and GPT models", "daily"), [others, { name: "daily" }]);
  const theirs = ["Image models", { text: "Their limit" }];
  assert.deepEqual(read("Image models", "monthly", "Their limit"), theirs);
  // Two of the same length in one group are told apart by their names alone.
  for (const text of ["Gemini Pro", "Gemini Flash", "Weekly limit for Gemini Pro"])
    assert.deepEqual(read("Gemini models", "weekly", text), [gemini, { text }]);
});

test("a bucket without its fraction has no number; a foreign answer has no windows", () => {
  const [bucket] = bucketsOf({ groups: [{ buckets: [{ bucketId: "gemini-5h" }] }] });
  assert.deepEqual(bucket.window, { label: { text: "gemini-5h" }, used: null, reset: "" });
  for (const groups of [undefined, "later", [null], [{ buckets: {} }], [{ buckets: [1, {}] }]])
    assert.deepEqual(bucketsOf({ groups }), []);
});

test("the second host adds the buckets that the first left out", () => {
  const read = (...ids: [string, number][]) =>
    bucketsOf({
      groups: [{ buckets: ids.map(([bucketId, left]) => ({ bucketId, remainingFraction: left })) }],
    });
  const daily = read(["3p-5h", 0.5]);
  assert.equal(hasGemini(daily), false);
  const all = merged(daily, read(["gemini-5h", 0.25], ["3p-5h", 1]));
  assert.equal(hasGemini(all), true);
  assert.deepEqual(
    all.map(({ id, window }) => [id, window.used]),
    [
      ["3p-5h", 50],
      ["gemini-5h", 75],
    ],
  );
});

test("a verification is told with a link to Google's accounts alone", () => {
  const body = (detail: object) => JSON.stringify({ error: { details: [{}, detail] } });
  const link = "https://accounts.google.com/signin/continue?x=1";
  const reason = "VALIDATION_REQUIRED";
  assert.deepEqual(verificationOf(body({ reason, metadata: { validation_url: link } })), { link });
  assert.deepEqual(verificationOf(body({ metadata: { validationUrl: link } })), { link });
  for (const other of [
    "https://accounts.google.com.example/x",
    "https://accounts.google.com@example.com/x",
    "http://accounts.google.com/x",
    "javascript:alert(1)//https://accounts.google.com/",
    undefined,
  ])
    assert.deepEqual(verificationOf(body({ reason, metadata: { validation_url: other } })), {
      link: undefined,
    });
  assert.equal(verificationOf(body({ reason: "SERVICE_DISABLED" })), undefined);
  assert.equal(verificationOf("<html>"), undefined);
  assert.equal(verificationOf("null"), undefined);
});

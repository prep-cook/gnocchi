// The mock's `GET /admin/v0/usage/costs`: the same figures on every run, counted back from today.

const DAY = 86_400_000;
const DAYS = 90;
/** A key that asked and was deleted since. */
export const DELETED_KEY = "3f2a91bc-5d0e-4c1b-8a77-0b6d2e9c4f15";

/**
 * [provider, model, price, requests of a day, thousands of input tokens of one]. The price is in
 * dollars per million tokens of input, of input from a cache and of output; null is no known price,
 * for a whole provider (kimi) and for one of two models (openrouter). The last one costs less than a
 * cent.
 */
const SOURCES = [
  ["claude", "claude-sonnet-4-5", [3, 0.3, 15], 420, 38],
  ["claude", "claude-opus-4-1", [15, 1.5, 75], 36, 52],
  ["codex", "gpt-5-codex", [1.25, 0.125, 10], 310, 44],
  ["codex", "gpt-5-mini", [0.25, 0.025, 2], 150, 9],
  ["gemini", "gemini-2.5-pro", [1.25, 0.125, 10], 64, 21],
  ["kimi", "kimi-k2", null, 48, 17],
  ["openai-compatible-openrouter", "qwen3-coder", null, 30, 12],
  ["openai-compatible-openrouter", "gpt-5", [1.25, 0.125, 10], 12, 8],
  ["aistudio", "gemini-2.5-flash-lite", [0.1, 0.01, 0.4], 1, 0.4],
];
const ONCE = "gemini-2.5-flash-lite";

const COUNTS = [
  "requests",
  "input_tokens",
  "cached_input_tokens",
  "cache_write_tokens",
  "output_tokens",
  "unpriced_tokens",
];

const two = (n) => String(n).padStart(2, "0");
/** The day `back` days before `now`, by the server's clock. */
function dayBefore(now, back) {
  const date = new Date(now);
  date.setDate(date.getDate() - back);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Most requests come with the first key, some with none. A fresh server has no key at all. */
const askers = ([first = "", second = "", third = ""]) => [
  first,
  second,
  first,
  third,
  first,
  second,
  "",
  first,
  DELETED_KEY,
];

function entryOf([provider, model, price, perDay, thousands], i, back, keys) {
  // A week's rhythm and a slow wave, so that no two days are alike.
  const level = (back % 7 < 2 ? 0.35 : 1) * (1 + 0.4 * Math.sin((back + i * 3) / 4));
  const requests = model === ONCE ? 1 : Math.max(1, Math.round(perDay * level));
  const input_tokens = Math.round(requests * thousands * 1000);
  const cached_input_tokens = Math.round(input_tokens * 0.62);
  const cache_write_tokens = price?.[0] >= 3 ? Math.round(input_tokens * 0.05) : 0;
  const output_tokens = Math.round(input_tokens * 0.03);
  // In billionths of a dollar, which are whole numbers at these prices.
  const [input, cached, output] = (price ?? [0, 0, 0]).map((dollars) => Math.round(dollars * 1000));
  const plain = input_tokens - cached_input_tokens - cache_write_tokens;
  const cost =
    plain * input +
    cached_input_tokens * cached +
    cache_write_tokens * input * 1.25 +
    output_tokens * output;
  return {
    day: back,
    provider,
    model,
    client_key: keys[(back + i) % keys.length],
    requests,
    input_tokens,
    cached_input_tokens,
    cache_write_tokens,
    output_tokens,
    unpriced_tokens: price ? 0 : input_tokens + output_tokens,
    cost: Math.round(cost),
  };
}

/** Every ninth day nobody worked, and the model that costs next to nothing was asked once. */
const usageOf = (keys) =>
  Array.from({ length: DAYS }, (_, back) => back)
    .filter((back) => back % 9 !== 4)
    .flatMap((back) =>
      SOURCES.filter(([, model]) => model !== ONCE || back === 1).map((source, i) =>
        entryOf(source, i, back, keys),
      ),
    );

function sumOf(entries) {
  const sum = Object.fromEntries(
    COUNTS.map((name) => [name, entries.reduce((n, entry) => n + entry[name], 0)]),
  );
  const nanos = entries.reduce((n, entry) => n + entry.cost, 0);
  const fraction = String(nanos % 1e9).padStart(9, "0");
  return { ...sum, cost_usd: `${Math.floor(nanos / 1e9)}.${fraction}` };
}

/**
 * The answer for `ids`, the keys that asked, with the date of the price list in use; throws what is
 * wrong with the query. Each key's part goes by its place in `ids`, so these stay the same.
 */
export function usageCosts({ from, to, group = "day" }, ids, prices_as_of, now = Date.now()) {
  if (!["day", "client_key", "provider", "model"].includes(group))
    throw new Error("invalid group: must be day, client_key, provider or model");
  const last = to ?? dayBefore(now, 0);
  const first = from ?? new Date(Date.parse(last) - 29 * DAY).toISOString().slice(0, 10);
  const length = (Date.parse(last) - Date.parse(first)) / DAY;
  if (!(length >= 0 && length < DAYS)) throw new Error("invalid from: at most 89 days before to");
  const entries = usageOf(askers(ids))
    .map((entry) => ({ ...entry, day: dayBefore(now, entry.day) }))
    .filter(({ day }) => day >= first && day <= last);
  const rows = Object.entries(Object.groupBy(entries, (entry) => entry[group]))
    .map(([value, own]) => ({ value, ...sumOf(own) }))
    .sort((a, b) => (a.value < b.value ? -1 : 1));
  return { from: first, to: last, group, prices_as_of, ...sumOf(entries), rows };
}

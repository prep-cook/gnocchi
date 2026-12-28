// The mock's `GET /admin/v0/model-prices`: what a million tokens of each served model cost, from the
// list, the configuration's own prices and each key group's multiplier, as the server layers them.

/** The list that the server is built with, and the one it reads from `models.prices`. */
const BUILT_IN_AS_OF = "2026-12-01";
const READ_AS_OF = "2026-12-20";
const DEFAULT_SOURCE = "https://models.dev/api.json";
const HOUR = 3_600_000;

const MEMBERS = ["input", "output", "cache-read", "cache-write"];
/** Dollars per million tokens, in the order of `MEMBERS`. A model that is missing has no price. */
const BUILT_IN = {
  "claude-sonnet-4-5": [3, 15, 0.3, 3.75],
  "claude-sonnet-4-5-thinking": [3, 15, 0.3, 3.75],
  "claude-opus-4-1": [15, 75, 1.5, 18.75],
  "claude-haiku-4-5": [1, 5, 0.1, 1.25],
  "gpt-5-codex": [1.25, 10, 0.125],
  "gpt-5": [1.25, 10, 0.125],
  "gpt-5-mini": [0.25, 2, 0.025],
  "gemini-2.5-pro": [1.25, 10, 0.125],
  "gemini-2.5-flash": [0.3, 2.5, 0.03],
  "gemini-2.5-flash-lite": [0.1, 0.4, 0.01],
  "copilot/gpt-5-mini": [0.25, 2, 0.025],
  "copilot/claude-sonnet-4.5": [3, 15, 0.3, 3.75],
  "grok-code-fast-1": [0.2, 1.5, 0.02],
};
/** Models that came out after the server was built. */
const NEW = { "grok-4": [3, 15, 0.75], "gemini-3-pro-high": [2, 12, 0.2] };

const sourceOf = (config) => String(config.models?.prices ?? "").trim() || DEFAULT_SOURCE;

/** The list in use. A host named `down` does not answer, which leaves the list read before. */
export function priceList(config, startedAt) {
  const source = sourceOf(config);
  if (source === "off") return { source, as_of: BUILT_IN_AS_OF, updated_at: null, error: null };
  const isDown = URL.parse(source)?.hostname.startsWith("down.") ?? false;
  return {
    source,
    as_of: READ_AS_OF,
    updated_at: new Date(startedAt - (isDown ? 50 : 1) * HOUR).toISOString(),
    error: isDown ? "connection timed out" : null,
  };
}

const matches = (pattern, model) => {
  const parts = pattern.trim().toLowerCase().split("*");
  const escaped = parts.map((part) => part.replace(/[\\^$.+?()[\]{}|]/g, "\\$&"));
  return new RegExp(`^${escaped.join(".*")}$`).test(model.toLowerCase());
};

/** The members that the matching entries name, the last one's where two name the same. */
function ownMembers(entries, model) {
  const own = {};
  for (const entry of entries ?? [])
    if (matches(entry.match, model))
      for (const name of MEMBERS) if (entry[name] != null) own[name] = Number(entry[name]);
  return own;
}

function listMembers(model, isOff) {
  const known = BUILT_IN[model] ?? (isOff ? undefined : NEW[model]) ?? [];
  return Object.fromEntries(known.map((dollars, i) => [MEMBERS[i], dollars]));
}

const isPriced = (members) => members.input !== undefined || members.output !== undefined;
const text = (dollars) => (dollars === undefined ? null : dollars.toFixed(9).replace(/\.?0+$/, ""));

/** The four members as the answer writes them; one that is not named is null. */
function priceOf(members) {
  if (!isPriced(members)) return null;
  const [input, output, cache_read, cache_write] = MEMBERS.map((name) => text(members[name]));
  return { input, output, cache_read, cache_write };
}

/** With the input's price for a cache member that nothing names. */
const complete = (members) => ({
  ...members,
  "cache-read": members["cache-read"] ?? members.input,
  "cache-write": members["cache-write"] ?? members.input,
});

function originOf(price, group, model, isBuiltIn) {
  if (!price) return null;
  if (Object.keys(group).length) return "key_group";
  if (Object.keys(model).length) return "model";
  return isBuiltIn ? "built_in" : "list";
}

function rowOf(config, { provider, id = null, prices = {} }, model) {
  const isOff = sourceOf(config) === "off";
  const list = listMembers(model, isOff);
  const own = ownMembers(config["model-prices"], model);
  const group = ownMembers(prices.models, model);
  const multiplier = Number(prices.multiplier ?? 1);
  const base = Object.entries({ ...list, ...own }).map(([k, dollars]) => [k, dollars * multiplier]);
  const price = priceOf(complete({ ...Object.fromEntries(base), ...group }));
  return {
    provider,
    key_group: id,
    model,
    price,
    origin: originOf(price, group, own, isOff),
    default: priceOf(list),
    multiplier: prices.multiplier == null ? null : String(prices.multiplier),
  };
}

/** What each key group serves: the models it lists, else its family's. */
function groupSources(config, catalogs) {
  return Object.entries(config["api-keys"] ?? {}).flatMap(([family, groups]) =>
    (groups ?? [])
      .filter((group) => !group.disabled && group.keys?.length)
      .map((group) => ({
        provider: family === "openai-compatibility" ? group.name.toLowerCase() : family,
        id: group["@id"],
        prices: group.prices,
        models: group.models?.length ? group.models.map(({ name }) => name) : catalogs[family],
      })),
  );
}

/** `providers` have an account that is on; `catalogs` hold the models of each provider. */
export function modelPrices(config, providers, catalogs, startedAt) {
  const accounts = providers.map((provider) => ({ provider, models: catalogs[provider] }));
  const models = [...accounts, ...groupSources(config, catalogs)].flatMap((source) =>
    (source.models ?? []).map((model) => rowOf(config, source, model)),
  );
  return { list: priceList(config, startedAt), models, links: [] };
}

const isNumberUpTo = (value, max) => typeof value === "number" && value >= 0 && value <= max;

/** The path of the first member or `match` that the server would refuse. */
function entryProblem(entries, at) {
  for (const [i, entry] of (entries ?? []).entries()) {
    if (!String(entry.match ?? "").trim()) return `${at}/${i}/match`;
    const wrong = MEMBERS.find((name) => entry[name] != null && !isNumberUpTo(entry[name], 1e6));
    if (wrong) return `${at}/${i}/${wrong}`;
  }
}

/** The path of the first price in `config` that the server would refuse. */
export function priceProblem(config) {
  const groups = Object.entries(config["api-keys"] ?? {}).flatMap(([family, list]) =>
    (list ?? []).map(({ prices }, i) => [prices ?? {}, `/api-keys/${family}/${i}/prices`]),
  );
  for (const [{ multiplier, models }, at] of groups) {
    if (multiplier != null && !isNumberUpTo(multiplier, 1000)) return `${at}/multiplier`;
    const wrong = entryProblem(models, `${at}/models`);
    if (wrong) return wrong;
  }
  return entryProblem(config["model-prices"], "/model-prices");
}

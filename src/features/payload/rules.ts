import type { Config } from "../../lib/api/config.ts";

/** The lists the server keeps rules in, in the order it applies them. */
const kinds = ["default", "default-raw", "override", "override-raw", "filter"] as const;
export type Kind = (typeof kinds)[number];

/** What a rule does, in the words the pages have for it. */
export const actions = ["default", "override", "filter"] as const;
export type Action = (typeof actions)[number];

const actionByKind: Record<Kind, Action> = {
  default: "default",
  "default-raw": "default",
  override: "override",
  "override-raw": "override",
  filter: "filter",
};

export const actionOf = (kind: Kind) => actionByKind[kind];

export const rulesPath = (kind: Kind) => `requests/payload/${kind}`;

/** What the server can send upstream, by the names its rules have for it. */
export const protocols = [
  "openai",
  "responses",
  "claude",
  "gemini",
  "interactions",
  "codex",
  "antigravity",
  "devin",
  "meta",
] as const;

export type RuleModel = { name?: string; protocol?: string };
/**
 * A filter's params are the paths it removes; every other rule maps a path to its value. The server
 * accepts a rule without params, and the config's schema promises none of the rest.
 */
export type Rule = { models?: RuleModel[]; params?: string[] | Record<string, unknown> | null };

/** The rules stored for `kind`; a kind the config lacks has none. */
export function rulesOf(config: Config, kind: Kind): Rule[] {
  const requests = config.requests as { payload?: Partial<Record<Kind, Rule[]>> } | undefined;
  return requests?.payload?.[kind] ?? [];
}

/** What a rule sets or removes: its paths, none for a rule without params. */
export const fieldsOf = ({ params }: Rule) =>
  Array.isArray(params) ? params : Object.keys(params ?? {});

/** One stored rule with its place: `key` is `<kind>:<index>`. */
export type RuleRow = { key: string; kind: Kind; index: number; rule: Rule };

/** A row for each rule, in the order the server applies them: a later one overwrites an earlier. */
export const rowsOf = (config: Config): RuleRow[] =>
  kinds.flatMap((kind) =>
    rulesOf(config, kind).map((rule, index) => ({ key: `${kind}:${index}`, kind, index, rule })),
  );

/**
 * The key of the rule that gets the focus once `removed` has gone: the one that moved into its
 * place, else the last of that kind, else the first rule. Undefined when none is left.
 */
export function survivorOf(rows: RuleRow[], removed: { kind: Kind; index: number }) {
  const same = rows.filter((row) => row.kind === removed.kind);
  return (same[Math.min(removed.index, same.length - 1)] ?? rows[0])?.key;
}

/**
 * The key of the rule in `open` once `left` is out of its list, where every later rule moves up one
 * place. Undefined when `left` is that rule.
 */
export function keyWithout(open: RuleRow | undefined, left: RuleRow) {
  if (!open || open.key === left.key) return undefined;
  const isLater = open.kind === left.kind && open.index > left.index;
  return isLater ? `${open.kind}:${open.index - 1}` : open.key;
}

/** The JSON value `source` spells, or `source` itself, as text, where it spells none. */
export function valueOf(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return source;
  }
}

/** One line of the form: a field's path and, unless the rule removes it, its value as typed. */
export type FieldLine = { id: number; path: string; value: string };
export type LineError = "empty" | "repeated";

/** The lines whose path is missing, or already named by a line above. */
export function lineErrors(lines: readonly FieldLine[]): Map<number, LineError> {
  const errors = new Map<number, LineError>();
  const seen = new Set<string>();
  for (const { id, path } of lines) {
    const name = path.trim();
    if (!name) errors.set(id, "empty");
    else if (seen.has(name)) errors.set(id, "repeated");
    seen.add(name);
  }
  return errors;
}

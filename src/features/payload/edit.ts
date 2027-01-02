// A rule in the form and back: what the form starts with, and the lists that a save stores.
import type { Config } from "../../lib/api/config.ts";
import { removeConfirmed } from "../../lib/api/configRemoval.ts";
import { equal } from "../../lib/compare.ts";
import {
  actionOf,
  rulesOf,
  rulesPath,
  valueOf,
  type Action,
  type FieldLine,
  type Kind,
  type Rule,
  type RuleModel,
  type RuleRow,
} from "./rules.ts";

// Selector holds no empty value, so "All" has a name of its own, and so have models that differ.
export const ANY = "any";
export const OWN = "own";

/** What the form holds. */
export type Draft = { names: string[]; protocol: string; action: Action; lines: FieldLine[] };

/** The lists of `-raw` rules hold each value as the text of its JSON. */
const isRaw = (kind: Kind) => kind.endsWith("-raw");

/** The text that `valueOf` reads as `value`; on one line, since the field would drop a break. */
const sourceOf = (value: unknown) =>
  typeof value === "string" && valueOf(value) === value && !/[\r\n]/.test(value)
    ? value
    : JSON.stringify(value);

function linesOf(kind: Kind, params: Rule["params"]): FieldLine[] {
  const fields: [path: string, value: string][] = Array.isArray(params)
    ? params.map((path) => [path, ""])
    : Object.entries(params ?? {}).map(([path, value]) => [
        path,
        isRaw(kind) && typeof value === "string" ? value : sourceOf(value),
      ]);
  return (fields.length ? fields : [["", ""]]).map(([path, value], id) => ({ id, path, value }));
}

/** The form for `row`, or for a new rule. */
export function draftOf(row?: RuleRow): Draft {
  const models = row?.rule.models ?? [];
  const names = [...new Set(models.flatMap(({ name }) => name || []))];
  const protocols = new Set(models.map(({ protocol }) => protocol || ANY));
  return {
    // Every model is the empty field, as it is for a new rule.
    names: names.length === 1 && names[0] === "*" ? [] : names,
    protocol: protocols.size > 1 ? OWN : ([...protocols][0] ?? ANY),
    action: row ? actionOf(row.kind) : "default",
    lines: linesOf(row?.kind ?? "default", row?.rule.params),
  };
}

/**
 * The models to store once the form changed them or their protocol. Entries of `row` whose name is
 * still chosen stay whole, and so do those without a name, which the form does not show. New names
 * take over the conditions of what they replace: of `*`, or each of one name that went.
 */
function modelsOf({ names, protocol }: Draft, row?: RuleRow): RuleModel[] {
  const stored = row?.rule.models ?? [];
  const chosen = names.length ? names : ["*"];
  const kept = stored.filter(({ name }) => !name || chosen.includes(name));
  // A field that was empty and still is chooses nothing: the rule may name no model at all.
  const isStillEmpty = row && !names.length && !draftOf(row).names.length;
  const added = isStillEmpty ? [] : chosen.filter((name) => !stored.some((m) => m.name === name));
  const gone = [...new Set(stored.flatMap(({ name }) => name || []))].filter(
    (name) => !chosen.includes(name),
  );
  const basesOf = (at: number): RuleModel[] => {
    const from = gone.includes("*") ? "*" : gone.length === added.length && gone[at];
    return from ? stored.filter(({ name }) => name === from) : [{}];
  };
  const models = [
    ...kept,
    ...added.flatMap((name, at) => basesOf(at).map((base) => ({ ...base, name }))),
  ];
  return models.map((model) => {
    if (protocol === OWN || protocol === (model.protocol || ANY)) return model;
    const next: RuleModel = { ...model, protocol };
    if (protocol === ANY) delete next.protocol;
    return next;
  });
}

/**
 * What the lines store: a filter lists the paths, every other rule maps a path to its value. What
 * reads as it did when the form opened on `row` is taken from there, not from its text.
 */
export function paramsOf(kind: Kind, lines: readonly FieldLine[], row?: RuleRow): Rule["params"] {
  const params = row?.rule.params;
  const shown = row ? linesOf(row.kind, params) : [];
  const pathOf = ({ path }: FieldLine) =>
    shown.some((line) => line.path === path) ? path : path.trim();
  if (kind === "filter") return lines.map(pathOf);
  const held = params && !Array.isArray(params) ? params : undefined;
  const typed = (source: string) => {
    const value = valueOf(source);
    if (!isRaw(kind)) return value;
    return value === source ? JSON.stringify(source) : source;
  };
  const valueFor = ({ path, value }: FieldLine) =>
    held && shown.some((line) => line.path === path && line.value === value)
      ? held[path]
      : typed(value);
  return Object.fromEntries(lines.map((line) => [pathOf(line), valueFor(line)]));
}

/**
 * The lists that storing `draft` changes. A new rule goes to the end of its action's list. `row`
 * keeps its place, or leaves its list for the end of the other one when its action changed; it must
 * still be the rule that the form was opened on. What the form did not change stays as stored.
 */
export function savedRules(config: Config, draft: Draft, row?: RuleRow) {
  // A rule of raw values stays one: its text says more than a number here can hold.
  const { action } = draft;
  const kind: Kind =
    row && isRaw(row.kind) && action !== "filter" ? (`${action}-raw` as const) : action;
  const start = row && draftOf(row);
  const rule: Rule = { ...row?.rule };
  if (draft.protocol !== start?.protocol || !equal(draft.names, start.names))
    rule.models = modelsOf(draft, row);
  if (kind !== row?.kind || !equal(draft.lines, start?.lines))
    rule.params = paramsOf(kind, draft.lines, row);
  const lists: Partial<Record<Kind, Rule[]>> = {};
  if (row) {
    const { index } = row;
    const rest = removeConfirmed(rulesOf(config, row.kind), index, row.rule, rulesPath(row.kind));
    lists[row.kind] = rest;
    if (kind === row.kind) {
      lists[kind] = [...rest.slice(0, index), rule, ...rest.slice(index)];
      return lists;
    }
  }
  lists[kind] = [...rulesOf(config, kind), rule];
  return lists;
}

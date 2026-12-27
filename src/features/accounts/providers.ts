// The provider cards: one per provider with an account or an API key group, those that need a
// person first.
import type { Row } from "../../lib/accountRows.ts";
import { label } from "../../lib/credentials.ts";
import { showOf, type Entry } from "../../lib/providerGroups.ts";
import { keyStepOf, stepOf, type KeyStep, type Step } from "../../lib/triage.ts";

/** The order of the cards; a provider this list does not know comes after, by name. */
const order = [
  "claude",
  "codex",
  "gemini",
  "antigravity",
  "openai-compatibility",
  "kimi",
  "kimi-ai",
  "xai",
  "devin",
  "copilot",
  "vertex",
  "meta",
  "interactions",
];

export type ProviderCard = {
  id: string;
  total: number;
  /** Accounts and key groups that serve now. */
  ready: number;
  /** Key groups no usage report says anything about. */
  unknown: number;
  act: number;
  wait: number;
};

const serves = new Set<Step | KeyStep>(["low", "serving", "partly"]);

export function cardsOf(rows: Row[], entries: Entry[]): ProviderCard[] {
  const cards = new Map<string, ProviderCard>();
  const add = (id: string, step: Step | KeyStep) => {
    const card = cards.get(id) ?? { id, total: 0, ready: 0, unknown: 0, act: 0, wait: 0 };
    cards.set(id, card);
    card.total++;
    if (serves.has(step)) card.ready++;
    if (step === "unknown") card.unknown++;
    if (step === "act") card.act++;
    if (step === "wait") card.wait++;
  };
  for (const row of rows) add(row.provider, stepOf(row.view));
  for (const entry of entries) add(entry.family, keyStepOf(showOf(entry)));
  const place = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  return [...cards.values()].sort(
    (a, b) =>
      Number(!a.act) - Number(!b.act) ||
      place(a.id) - place(b.id) ||
      label(a.id).localeCompare(label(b.id)),
  );
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { findSettings, sectionIds, type SectionId } from "./sections.ts";
import type { SettingsGroup } from "./SettingsRows.tsx";

const card = (...rows: [title: string, hint?: string][]): SettingsGroup => ({
  title: "",
  entries: rows.map(([title, hint]) => ({ id: title, title, hint, icon: "info", control: null })),
});
const groups = {
  ...(Object.fromEntries(sectionIds.map((id) => [id, []])) as unknown as Record<
    SectionId,
    SettingsGroup[]
  >),
  routing: [card(["Retry rounds"]), card(["Rest", "Before a retry"])],
  network: [card(["Port"])],
  about: [card(["cooker", "Retry later"])],
};
const found = (term: string) =>
  findSettings(groups, term, (id) => id).map((g) => [g.title, g.entries.map((e) => e.title)]);

test("a search finds names and explanations in every section, a card per section", () => {
  assert.deepEqual(found(" retry "), [
    ["routing", ["Retry rounds", "Rest"]],
    ["about", ["cooker"]],
  ]);
  assert.deepEqual(found("nothing like it"), []);
});

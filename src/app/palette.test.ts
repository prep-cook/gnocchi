import { strict as assert } from "node:assert";
import { test } from "node:test";
import { dialogOf, modelItems, settingItems } from "./palette.ts";

const settings = [
  { id: "observability/logs/request-log", section: "logs", title: "Request log" },
  { id: "routing/retry/request-retry", section: "routing", title: "Retry rounds" },
];
const labels = (items: { label: string }[]) => items.map((i) => i.label);

test("a setting is found by every word of its name, from two characters on", () => {
  assert.deepEqual(labels(settingItems(settings, "LOG req", "Settings")), ["Request log"]);
  assert.deepEqual(settingItems(settings, "r", "Settings"), []);
  assert.deepEqual(settingItems(settings, " r ", "Settings"), []);
  assert.deepEqual(settingItems(settings, "port", "Settings"), []);
});

test("a setting opens the dialog at its field, over the page shown", () => {
  const [item] = settingItems(settings, "retry", "Settings");
  assert.deepEqual(dialogOf(item.id), {
    open: "settings",
    section: "routing",
    setting: "routing/retry/request-retry",
  });
});

test("a model opens its details, and one ID in two catalogs is two items", () => {
  const list = [
    { channel: "claude", id: "claude-opus-4-1" },
    { channel: "vertex", id: "claude-opus-4-1" },
    { channel: "codex", id: "gpt-5" },
  ];
  const items = modelItems(list, "opus", "Models");
  assert.deepEqual(
    items.map((i) => i.auxiliaryData?.provider),
    ["claude", "vertex"],
  );
  assert.equal(dialogOf(items[0].id), null);
  const query = new URLSearchParams(items[0].id.slice(items[0].id.indexOf("?")));
  assert.equal(query.get("model"), "claude/claude-opus-4-1");
});

test("at most 8 are listed", () => {
  const list = Array.from({ length: 20 }, (_, i) => ({ channel: "codex", id: `gpt-${i}` }));
  assert.equal(modelItems(list, "gpt", "Models").length, 8);
});

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { accountFilter, accountOfFilter, logFilterOf, logsHref } from "./logsHref.ts";

const paramsOf = (href: string) => new URLSearchParams(href.slice(href.indexOf("?") + 1));

test("the address holds the tab, its filter and the open row, and leaves out the defaults", () => {
  assert.equal(logsHref(), "#activity?view=logs");
  assert.equal(logsHref({ tab: "errors" }), "#activity?view=logs&tab=errors");
  assert.equal(
    logsHref({ tab: "app", filter: "warn", open: "~1 2" }),
    "#activity/~1%202?view=logs&tab=app&filter=warn",
  );
});

test("a key group in the address reads back as the live tab's filter", () => {
  const filter = "openai-compatibility:0b1c";
  const read = paramsOf(logsHref({ filter })).get("filter") ?? "";
  assert.equal(logFilterOf("live", read), filter);
});

test("an account in the address reads back, and is no key group", () => {
  const read = paramsOf(logsHref({ filter: accountFilter("a:1") })).get("filter") ?? "";
  assert.equal(accountOfFilter(logFilterOf("live", read)), "a:1");
  assert.equal(accountOfFilter("claude:1"), undefined);
  assert.equal(accountOfFilter(undefined), undefined);
});

test("a filter the tab does not have shows everything", () => {
  assert.equal(logFilterOf("live", "failed"), "failed");
  assert.equal(logFilterOf("live", "warn"), undefined);
  assert.equal(logFilterOf("app", "error"), "error");
  assert.equal(logFilterOf("app", "claude:1"), undefined);
  assert.equal(logFilterOf("errors", "failed"), undefined);
  assert.equal(logFilterOf("live", undefined), undefined);
});

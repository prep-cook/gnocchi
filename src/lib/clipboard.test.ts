import assert from "node:assert/strict";
import { test } from "node:test";
import { provideClipboard } from "./clipboard.ts";

test("a browser's own clipboard stays", () => {
  const own = {};
  Object.defineProperty(navigator, "clipboard", { value: own, configurable: true });
  try {
    provideClipboard();
    assert.equal(navigator.clipboard, own);
  } finally {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

test("without one, a write is refused in the way the library's hook answers", async () => {
  provideClipboard();
  await assert.rejects(navigator.clipboard.writeText("sk-http"), { name: "NotAllowedError" });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { compact } from "./compact.ts";
import { loadLocale, setLocale } from "./i18n.ts";

test("a short number has three digits and the same letter in every language", async () => {
  try {
    for (const locale of ["en", "zh-TW", "zh-CN"] as const) {
      await loadLocale(locale);
      setLocale(locale);
      assert.deepEqual(
        [0, 0.002, 107, 495_000, 24_360_000, 796_000_000, 1_200_000_000, 1.2e12].map(compact),
        ["0", "0.002", "107", "495K", "24.4M", "796M", "1.2B", "1,200B"],
      );
    }
  } finally {
    setLocale("en");
  }
});

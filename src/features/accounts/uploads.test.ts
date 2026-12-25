import assert from "node:assert/strict";
import { test } from "node:test";
import { t } from "../../lib/i18n.ts";
import { checkUploads } from "./uploads.ts";

test("an account file that does not name its provider is refused with the reason", async () => {
  const file = (name: string, content: string) => new File([content], name);
  const { accepted, refused } = await checkUploads([
    file("ok.json", '{"type":"claude"}'),
    file("list.json", '[{"type":"claude"},{"type":"codex"}]'),
    file("untyped.json", '{"access_token":"x"}'),
    file("blank.json", '{"type":" "}'),
    file("half.json", '[{"type":"claude"},{}]'),
    file("notes.txt", "hello"),
  ]);
  assert.deepEqual(
    accepted.map((f) => f.name),
    ["ok.json", "list.json"],
  );
  const noType = t("accounts.upload.noType");
  assert.deepEqual(refused, [
    { name: "untyped.json", why: noType },
    { name: "blank.json", why: noType },
    { name: "half.json", why: noType },
    { name: "notes.txt", why: t("accounts.upload.notJson") },
  ]);
});

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

fakeServer();
const { ApiError } = await import("./api/client.ts");
const { routes } = await import("./api/routes.ts");
const { loadLocale, setLocale } = await import("./i18n.ts");
const { errorText, serverErrorText } = await import("./serverErrors.ts");

test("a known error code reads in the page's language, any other as the server said it", async () => {
  await loadLocale("zh-TW");
  setLocale("zh-TW");
  try {
    const refused = (code: string, message: string) =>
      errorText(new ApiError(message, 422, code, routes.readConfig));
    assert.equal(refused("secret_destination_changed", "x"), "位址已變更，請重新輸入每把金鑰。");
    assert.equal(refused("invalid_config", "bad port"), "伺服器不接受此值（bad port）");
    assert.equal(refused("something_new", "it broke"), "it broke");
    assert.equal(refused("logging_disabled", "x"), "伺服器未將日誌寫入檔案。");
    assert.equal(refused("sign_in_failed", "x"), "伺服器無法開始登入。");
    // A failed sign-in says why with a message alone.
    assert.equal(serverErrorText("OAuth transport failed"), "伺服器無法連線到供應商的登入服務。");
    assert.equal(serverErrorText("toString"), "toString");
  } finally {
    setLocale("en");
  }
});

test("the server's errors for refresh, sign-in, Vertex file and update check are worded", async () => {
  await loadLocale("zh-TW");
  setLocale("zh-TW");
  try {
    const worded = (code: string, message: string) => serverErrorText(code, message);
    assert.equal(worded("refresh_failed", "x"), "伺服器無法更新權杖（x）");
    assert.equal(
      worded("not_renewable", "x"),
      "無法更新此帳號的權杖。請重新登入，或重新上傳憑證檔。",
    );
    assert.equal(
      worded("refresh_failed", "OAuth transport failed"),
      "伺服器無法連線到供應商的登入服務。",
    );
    assert.equal(
      worded("request_failed", "Could not check the latest release."),
      "伺服器向遠端伺服器送出的請求失敗。",
    );
    assert.equal(
      worded("unexpected_status", "status 200"),
      "遠端伺服器傳回了非預期的狀態（status 200）",
    );
    assert.equal(
      worded("invalid_credential", "the file is not valid JSON"),
      "此檔案不是有效的 JSON。",
    );
    assert.equal(worded("invalid_credential", "project_id missing"), "此檔案缺少 project_id。");
    assert.equal(worded("credential_busy", "x"), "伺服器正在更新此帳號。請重試。");
    assert.equal(worded("invalid_callback", "x"), "此網址不屬於這次登入。請重新貼上完整網址。");
    // A failed sign-in has a message and no code.
    assert.equal(
      serverErrorText("Failed to fetch user info: timed out"),
      "伺服器無法向供應商取得帳號資料（等候回應逾時）",
    );
    assert.equal(
      serverErrorText("Failed to exchange token: HTTP 502"),
      "伺服器無法向供應商取得權杖（HTTP 502）",
    );
    assert.equal(
      serverErrorText("Failed to exchange authorization code for tokens"),
      "伺服器無法向供應商取得權杖。",
    );
    assert.equal(
      serverErrorText("Failed to exchange authorization code for tokens: OAuth transport failed"),
      "伺服器無法向供應商取得權杖（OAuth transport failed）",
    );
    assert.equal(serverErrorText("Failed to exchange token"), "伺服器無法向供應商取得權杖。");
    assert.equal(
      serverErrorText("Timeout waiting for OAuth callback"),
      "登入未在時限內完成。請重新開始。",
    );
    assert.equal(
      serverErrorText("Authentication failed: kimi: status 400"),
      "登入失敗（kimi: status 400）",
    );
  } finally {
    setLocale("en");
  }
});

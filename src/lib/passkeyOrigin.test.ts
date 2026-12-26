import assert from "node:assert/strict";
import { test } from "node:test";
import { isPasskeyOrigin } from "./passkeyOrigin.ts";

test("a passkey address is an HTTPS origin with a host name, or localhost", () => {
  for (const right of [
    "https://router.example",
    "https://router.example:8443",
    "https://localhost",
    "http://localhost:8317",
  ])
    assert.equal(isPasskeyOrigin(right), true, right);
  for (const wrong of [
    "",
    "router.example",
    "http://router.example",
    "https://192.168.1.2",
    "https://[::1]:8317",
    "http://127.0.0.1:8317",
    "https://router.example/",
    "https://router.example/management.html",
    "https://router.example:443",
    "https://Router.example",
  ])
    assert.equal(isPasskeyOrigin(wrong), false, wrong);
});

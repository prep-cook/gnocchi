import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceName } from "./deviceName.ts";

const WEBKIT = "AppleWebKit/537.36 (KHTML, like Gecko)";

test("a browser is named by its own mark, not by the ones it carries for others", () => {
  for (const [agent, name] of [
    [`(Windows NT 10.0; Win64; x64) ${WEBKIT} Chrome/143.0 Safari/537.36`, "Chrome on Windows"],
    [`(Windows NT 10.0) ${WEBKIT} Chrome/143.0 Safari/537.36 Edg/143.0`, "Edge on Windows"],
    [`(Linux; Android 16; K) ${WEBKIT} Chrome/143.0 Mobile Safari/537.36`, "Chrome on Android"],
    ["(iPhone; CPU iPhone OS 19_1 like Mac OS X) Version/19.1 Safari/604.1", "Safari on iPhone"],
    ["(Macintosh; Intel Mac OS X 10_15_7) Version/19.1 Safari/605.1.15", "Safari on macOS"],
    ["(X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0", "Firefox on Linux"],
    ["curl/8.17", ""],
  ])
    assert.equal(deviceName(`Mozilla/5.0 ${agent}`), name);
});

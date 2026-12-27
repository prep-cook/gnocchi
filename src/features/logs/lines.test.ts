import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { LogPage } from "../../lib/api/logs.ts";
import {
  appendPage,
  lineAt,
  MAX_LINES,
  parseLine,
  SHOWN_BYTES,
  shownLines,
  shownPart,
  shortTime,
} from "./lines.ts";

const page = (lines: string[], cursor: string, reset = false): LogPage => ({
  lines,
  links: [{ rel: "next", href: `logs?marker=${cursor}` }],
  line_count: lines.length,
  latest_timestamp: 0,
  marker_reset: reset,
});
const texts = (lines: { text: string }[]) => lines.map((l) => l.text);

test("parse: the server's shape with and without a source part; dashes are no request id", () => {
  assert.deepEqual(
    parseLine("[2026-11-08 12:00:01] [a1b2c3d4] [warn ] [handler.go:42] cooling", 0).parsed,
    { time: "2026-11-08 12:00:01", requestId: "a1b2c3d4", level: "warn", message: "cooling" },
  );
  assert.deepEqual(parseLine("[2026-11-08 12:00:02] [--------] [INFO] started", 1).parsed, {
    time: "2026-11-08 12:00:02",
    requestId: "",
    level: "info",
    message: "started",
  });
  assert.equal(parseLine("panic: boom", 2).parsed, undefined);
});

test("a line's time keeps its date unless it is today's", () => {
  const today = new Date(2026, 0, 5, 23, 59);
  assert.equal(shortTime("2026-01-05 00:00:07", today), "00:00:07");
  assert.equal(shortTime("2026-01-04 23:59:59", today), "2026-01-04 23:59:59");
  assert.equal(shortTime("2025-01-05 12:00:00", today), "2025-01-05 12:00:00");
  // A line whose time is not a date and a clock is shown as written.
  assert.equal(shortTime("12:00:00", today), "12:00:00");
  assert.equal(shortTime("", today), "");
});

test("append: lines follow the previous ones; a reset starts over; the newest are kept", () => {
  const first = appendPage(undefined, page(["a", "b"], "c2"));
  assert.deepEqual(texts(first.lines), ["a", "b"]);
  const next = appendPage(first, page(["c"], "c3"));
  assert.deepEqual(texts(next.lines), ["a", "b", "c"]);
  assert.deepEqual(
    next.lines.map((l) => l.key),
    [0, 1, 2],
  );
  assert.equal(next.cursor, "c3");
  const reset = appendPage(next, page(["x"], "c1", true));
  assert.deepEqual(texts(reset.lines), ["x"]);
  assert.equal(reset.lines[0].key, 3);
  const many = appendPage(
    reset,
    page(
      Array.from({ length: MAX_LINES }, (_, i) => String(i)),
      "c9",
    ),
  );
  assert.equal(many.lines.length, MAX_LINES);
  assert.equal(many.lines[0].text, "0");
});

test("append: an empty page keeps the same tail unless the cursor moved", () => {
  const tail = appendPage(undefined, page(["a"], "c1"));
  assert.equal(appendPage(tail, page([], "c1")), tail);
  assert.equal(appendPage(tail, page([], "c2")).cursor, "c2");
});

/** An access line as the server writes it. */
const access = (method: string, path: string, status = 200) =>
  `[2026-11-08 12:00:01] [--------] [info ] [api.rs:360] ${status} |  1ms |  127.0.0.1 | ${method.padEnd(7)} "${path}"`;

test("shown: the dashboard's own requests only when asked for, by the request's path", () => {
  const own = [
    access("GET", "/admin/v0/logs"),
    access("GET", "/management.html"),
    access("GET", "/assets/index-a1b2.js"),
    access("GET", "/fonts/figtree.woff2"),
    access("GET", "/favicon.svg"),
    access("GET", "/favicon.ico"),
    "200 | 1.2ms | 127.0.0.1 | GET /admin/v0/credentials",
  ];
  const others = [
    access("POST", "/v1/messages"),
    access("GET", "/v1/files/assets/a"),
    access("GET", "/administrator"),
    "[2026-11-08 12:00:02] [--------] [warn ] upstream https://relay.example.invalid/admin/x refused",
  ];
  const lines = [...own, ...others].map(parseLine);
  assert.deepEqual(texts(shownLines(lines, "", false)), others);
});

test("shown: a refused or failed call of the API stays in the default view", () => {
  const hidden = [access("GET", "/admin/v0/logs", 204), access("GET", "/admin/v0/logs", 304)];
  const kept = [
    access("POST", "/admin/v0/session", 401),
    access("GET", "/admin/v0/config/export", 403),
    access("PUT", "/admin", 500),
  ];
  const lines = [...hidden, ...kept].map(parseLine);
  assert.deepEqual(texts(shownLines(lines, "", false)), kept);
});

test("shown: everything when asked for; the filter ignores case", () => {
  const lines = [access("GET", "/admin/v0/logs"), "POST /v1/messages", "upstream Error 502"].map(
    parseLine,
  );
  assert.deepEqual(texts(shownLines(lines, "", false)), [
    "POST /v1/messages",
    "upstream Error 502",
  ]);
  assert.equal(shownLines(lines, "", true), lines);
  assert.deepEqual(texts(shownLines(lines, " error ", true)), ["upstream Error 502"]);
  assert.deepEqual(texts(shownLines(lines, "logs", false)), []);
});

test("shown: a level keeps that level and worse, and drops lines without one", () => {
  const lines = [
    "[2026-11-08 12:00:01] [a1] [debug] picked",
    "[2026-11-08 12:00:02] [a1] [warn ] cooling",
    "[2026-11-08 12:00:03] [a1] [error] upstream 502",
    "plain text",
  ].map((t, i) => parseLine(t, i));
  assert.deepEqual(
    shownLines(lines, "", true, "warn").map((l) => l.parsed?.level),
    ["warn", "error"],
  );
  assert.deepEqual(
    shownLines(lines, "a1", true, "error").map((l) => l.parsed?.message),
    ["upstream 502"],
  );
});

test("open: a request's worst line speaks for it; a line without a request opens alone", () => {
  const lines = [
    "[2026-11-08 12:00:01] [aa] [info ] in",
    "[2026-11-08 12:00:02] [aa] [error] broke",
    "[2026-11-08 12:00:03] [aa] [info ] out",
    "plain",
  ].map(parseLine);
  assert.equal(lineAt(lines, "aa")?.parsed?.message, "broke");
  assert.equal(lineAt(lines, "~3")?.text, "plain");
  assert.equal(lineAt(lines, "bb"), undefined);
});

test("an error log is shown whole up to the limit, and cut after it", async () => {
  const whole = await shownPart(new Blob(["x".repeat(SHOWN_BYTES)]));
  assert.deepEqual([whole.text.length, whole.isCut], [SHOWN_BYTES, false]);
  const long = await shownPart(new Blob(["x".repeat(SHOWN_BYTES + 1)]));
  assert.deepEqual([long.text.length, long.isCut], [SHOWN_BYTES, true]);
});

test("a cut inside a character leaves no broken one behind", async () => {
  const { text } = await shownPart(new Blob([`x${"帳".repeat(SHOWN_BYTES / 2)}`]));
  assert.match(text, /^x帳+$/);
  const own = await shownPart(new Blob(["x".repeat(SHOWN_BYTES - 3), "\uFFFD", "more"]));
  assert.equal(own.text.at(-1), "\uFFFD");
});

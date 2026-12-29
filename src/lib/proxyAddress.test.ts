import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dottedProxy,
  isMaskedProxy,
  isPasted,
  joinProxy,
  noProxy,
  proxyProblem,
  splitProxy,
  takesLogin,
} from "./proxyAddress.ts";

const stored = splitProxy("http://team%40work:$secret@proxy.example:8080");

test("a user name and a password of any characters go into one URL and come back", () => {
  const typed = { address: "socks5://proxy.example:1080", user: "a@b:c", password: "p@:/#% 密é" };
  const url = joinProxy(typed);
  assert.equal(url, "socks5://a%40b%3Ac:p%40%3A%2F%23%25%20%E5%AF%86%C3%A9@proxy.example:1080");
  assert.deepEqual(splitProxy(url), typed);
  assert.equal(joinProxy({ ...typed, password: "" }), "socks5://a%40b%3Ac@proxy.example:1080");
  assert.equal(joinProxy({ ...typed, user: "", password: "k" }), "socks5://:k@proxy.example:1080");
});

test("an address without a login stays as it is, and so does a text that is no URL", () => {
  for (const address of ["", "direct", "http://h:1/a?b=u@c", "h:1", "http://[::1]:8080"])
    assert.deepEqual(splitProxy(address), { ...noProxy, address }, address);
  // Escapes that are no text are kept, and only the authority is searched for the login.
  assert.deepEqual(splitProxy("http://100%:%FF@h/x@y"), {
    address: "http://h/x@y",
    user: "100%",
    password: "%FF",
  });
});

test("a text put in at once is told from a typed key, however long what it replaces was", () => {
  for (const [before, after] of [
    ["", "ab"],
    ["http://long.example:8080", "http://u:p@h"],
    ["http://h", "http://u:p@h"],
  ])
    assert.equal(isPasted(before, after), true, after);
  for (const [before, after] of [
    ["", "a"],
    ["http://h", "http://h1"],
    ["aa", "aaa"],
    ["http://h1", "http://h"],
    ["http://h", ""],
    ["abc", "x"],
  ])
    assert.equal(isPasted(before, after), false, after);
});

test("the words for no proxy, and no address, take no login", () => {
  const login = { user: "u", password: "p" };
  for (const address of ["", " ", "direct", "None", "$secret"]) {
    assert.equal(takesLogin({ address, ...login }), false, address);
    assert.equal(joinProxy({ address, ...login }), address.trim());
  }
  assert.equal(takesLogin({ address: "http://h", ...login }), true);
});

test("a stored password stays only with the address and the user name it was stored for", () => {
  assert.deepEqual(stored, {
    address: "http://proxy.example:8080",
    user: "team@work",
    password: "$secret",
  });
  assert.equal(proxyProblem(stored, stored), undefined);
  assert.equal(joinProxy(stored, stored), "http://team%40work:$secret@proxy.example:8080");
  const moved = { ...stored, address: "http://other.example:8080" };
  assert.equal(proxyProblem(moved, stored), "password");
  assert.equal(proxyProblem({ ...stored, user: "other" }, stored), "password");
  assert.equal(proxyProblem({ ...moved, password: "again" }, stored), undefined);
  // What it protects goes to another place, so the same proxy asks for it too.
  assert.equal(proxyProblem(stored, stored, true), "password");
  assert.equal(proxyProblem(noProxy, noProxy, true), undefined);
  // Without the user name there is no login left.
  assert.equal(joinProxy({ ...moved, user: "" }, stored), "http://other.example:8080");
  assert.equal(joinProxy({ ...stored, address: "" }, stored), "");
});

test("an address the server cannot use is named, and one it does not show may stay", () => {
  for (const address of ["h:1", "ftp://h", "socks5://", "http:proxy.example", "http:/h"])
    assert.equal(proxyProblem({ ...noProxy, address }, noProxy), "address", address);
  const unreadable = splitProxy("$secret");
  assert.equal(proxyProblem(unreadable, unreadable), undefined);
  assert.equal(proxyProblem(unreadable, unreadable, true), "address");
  assert.equal(proxyProblem(noProxy, unreadable), undefined);
});

test("a password is dots where a change is reviewed", () => {
  assert.equal(dottedProxy("http://u:typed@h:1"), "http://u:•••@h:1");
  for (const url of ["http://u:$secret@h:1", "$secret", "http://u@h:1", "direct", ""])
    assert.equal(dottedProxy(url), url);
  assert.deepEqual(["$secret", "http://u:$secret@h", "http://u:p@h", ""].map(isMaskedProxy), [
    true,
    true,
    false,
    false,
  ]);
});

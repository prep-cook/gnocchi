import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeServer } from "./api/fakeServer.testSupport.ts";

fakeServer();
// The page address must exist before the API client initializes its module-level base URL.
const { ApiError } = await import("./api/client.ts");
const { routes } = await import("./api/routes.ts");
const { refusedField, refusedKeys } = await import("./configRefusal.ts");

const refusal = (resource?: string, pointer?: string) =>
  new ApiError("refused", 422, "invalid_config", routes.applyConfig, { resource, pointer });

test("a refusal leads from the top of the config to the refused value", () => {
  assert.deepEqual(refusedKeys(refusal("setting/management", "/allowed-hosts/0")), [
    "management",
    "allowed-hosts",
    "0",
  ]);
  // No section of the config may be taken for a provider of the same name.
  assert.deepEqual(refusedKeys(refusal("provider/requests", "/proxy-url")), [
    "provider",
    "requests",
    "proxy-url",
  ]);
  assert.deepEqual(refusedKeys(refusal("setting/client", "/a~1b/c~01")), ["client", "a/b", "c~1"]);
  assert.equal(refusedKeys(refusal()), undefined);
  assert.equal(refusedKeys(new Error("offline")), undefined);
});

test("a refused field is named by its path inside the edited value", () => {
  const timeouts = refusal("setting/requests", "/upstream-timeouts/total-second");
  assert.equal(refusedField(timeouts, "requests/upstream-timeouts", {}), "total-second");
  const servers = refusal("setting/multimedia", "/ice-servers/0/urls");
  assert.equal(refusedField(servers, "multimedia", {}), "ice-servers.0.urls");
  // The value as a whole, a value beside it, and a server that does not say.
  const whole = refusal("setting/requests", "/upstream-timeouts");
  assert.equal(refusedField(whole, "requests/upstream-timeouts", 5), "");
  const beside = refusal("setting/requests", "/proxy-url");
  assert.equal(refusedField(beside, "requests/upstream-timeouts", {}), "");
  assert.equal(refusedField(refusal(), "multimedia", {}), "");
});

test("a refused router is named by its place in the list", () => {
  const list = [{ "@id": "router-1", name: "fast" }, { name: "cheap" }];
  const field = (id: string) =>
    refusedField(refusal(`router/${id}`, "/targets/2"), "model-routers", list);
  assert.equal(field("router-1"), "0.targets.2");
  assert.equal(field("cheap"), "1.targets.2");
  assert.equal(field("router-7"), "");
  const clash = [
    { "@id": "r1", name: "cheap" },
    { "@id": "cheap", name: "fast" },
  ];
  const named = refusedField(refusal("router/cheap", "/targets/2"), "model-routers", clash);
  assert.equal(named, "1.targets.2");
});

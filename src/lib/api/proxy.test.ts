import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeServer } from "./fakeServer.testSupport.ts";

const server = fakeServer();
const { listClientModels } = await import("./proxy.ts");
const { publicRoutes } = await import("./routes.ts");

test("the client's models are read at a route that check:api compares with the server's", async () => {
  server.answer = () => Response.json({ data: [{ id: "m", owned_by: "o" }] });
  assert.deepEqual(await listClientModels("client-key"), [{ id: "m", owned_by: "o" }]);
  assert.equal(server.sent[0].url.pathname, publicRoutes.listClientModels.path);
});

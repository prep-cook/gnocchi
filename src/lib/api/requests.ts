import { request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

/**
 * A request the server sends with a credential's token. The provider's answer comes back with
 * HTTP 200 even when the provider failed: check `status_code`.
 */
export const callProvider = (call: components["schemas"]["ProbeRequest"]) =>
  request<components["schemas"]["Probe"]>(routes.callProvider, { body: call });

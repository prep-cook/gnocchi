import { request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

type Schemas = components["schemas"];
export type Passkey = Schemas["DashboardPasskey"];

/** Whether passkeys work at the address this page is open at. Needs no session. */
export async function passkeysWorkHere(signal?: AbortSignal) {
  const call = { signal, outside: {} };
  return (await request<Schemas["AdminVersions"]>(routes.apiVersions, call)).passkeys;
}

/** Oldest first, and all of them: the server cuts the list into pages only when asked to. */
export async function listPasskeys(signal?: AbortSignal) {
  return (await request<Schemas["DashboardPasskeys"]>(routes.listPasskeys, { signal })).passkeys;
}

export const startPasskeySignIn = (body: Schemas["SignIn"], signal: AbortSignal) =>
  request<Schemas["PasskeyCeremony"]>(routes.startPasskeySignIn, { body, signal, outside: {} });

export function startPasskey(label: string, key: string, signal: AbortSignal) {
  const body: Schemas["PasskeyEnrolment"] = { label };
  return request<Schemas["PasskeyCeremony"]>(routes.startPasskey, { body, key, signal });
}

/** The options stand for the key this once, so it does not go again. */
export const finishPasskey = (body: Schemas["PasskeyCreation"], signal: AbortSignal) =>
  request<Passkey>(routes.finishPasskey, { body, signal });

/** Ends every session of the dashboard, this one too. */
export const deletePasskey = ({ id, rev }: Passkey, key: string) =>
  request<void>(routes.deletePasskey, { params: { id }, ifMatch: rev, key });

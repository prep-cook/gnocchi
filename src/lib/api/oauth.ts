import { request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

type Schemas = components["schemas"];

/**
 * Start a provider sign-in. `forward` asks the server to catch the provider's redirect on its
 * local callback port (claude, codex, antigravity). Unknown providers answer 404 provider_not_found.
 */
export const startSignIn = (provider: string, forward: boolean, signal?: AbortSignal) =>
  request<Schemas["StartedSignIn"]>(routes.startSignIn, {
    body: { provider, webui: forward } satisfies Schemas["SignInRequest"],
    signal,
  });

/** An unknown or expired sign-in answers 404 not_found. */
export const readSignIn = (id: string, signal?: AbortSignal) =>
  request<Schemas["SignInState"]>(routes.readSignIn, { params: { id }, signal });

export const cancelSignIn = (id: string) =>
  request<Schemas["SignInCancellation"]>(routes.cancelSignIn, { params: { id } });

export type VertexImport = Schemas["ImportedCredential"];

/** Import a Vertex service-account file. An empty location makes the server use us-central1. */
export function importVertex(file: File, location: string) {
  const form = new FormData();
  const add = (field: keyof Schemas["CredentialImport"], value: string | File) =>
    form.append(field, value);
  add("file", file);
  if (location) add("location", location);
  return request<VertexImport>(routes.importCredential, { body: form });
}

/** Finish a sign-in from the browser's final URL when the redirect page did not load. */
export const submitCallback = (id: string, redirectUrl: string) =>
  request<Schemas["CallbackReceipt"]>(routes.submitCallback, {
    params: { id },
    body: { redirect_url: redirectUrl } satisfies Schemas["PastedCallback"],
  });

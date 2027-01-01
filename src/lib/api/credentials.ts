import { request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

type Schemas = components["schemas"];

export type Cooldown = {
  scope: "credential" | "model";
  model_key?: string;
  reason:
    | "credential_quota"
    | "quota"
    | "unauthorized"
    | "payment_required"
    | "not_found"
    | "transient_error"
    | "unknown";
  retry_at: string;
  remaining_seconds: number;
  /** The upstream's stated reset when the trusted cooldown bound cut it. */
  recover_at?: string;
  backoff_level?: number;
  http_status?: number;
};

/** Ten minutes of traffic from `start` (UTC) on; the server always sends 20, oldest first. */
export type RequestBucket = { start: string; success: number; failed: number };

/** Rate-limit headers and quota fields the server saw on real traffic, without asking the provider. */
type QuotaObservation = { observed_at?: string; signals: Record<string, string> };

/** What is left of one limit; a part is absent where the provider did not say. */
export type ReportedBucket = Schemas["QuotaBucket"];

/** The limits that the server asked the provider for. */
export type ReportedQuota = Schemas["CredentialQuota"];

export type Credential = {
  id: string;
  /** Hash of the stored document; a write names the one it was decided on. */
  document_hash?: string;
  auth_index: string;
  name: string;
  provider: string;
  label: string;
  status: "active" | "disabled" | "error";
  status_message: string;
  /** Where to verify the account, while the provider asks for that. */
  verification_url: string | null;
  disabled: boolean;
  unavailable: boolean;
  runtime_only: boolean;
  source: "memory" | "file";
  size: number;
  success: number;
  failed: number;
  recent_requests: RequestBucket[];
  quota: QuotaObservation;
  /** The last that the server read, after use or for `fetchQuota`; absent before the first. */
  reported_quota?: ReportedQuota;
  /** The server can ask the provider for the limits. */
  supports_quota?: boolean;
  cooldowns: Cooldown[];
  model_quotas?: Record<string, QuotaObservation>;
  email?: string;
  project_id?: string;
  account_type?: "oauth" | "api_key";
  account?: string;
  /** Only for a credential without a stored document. */
  created_at?: string;
  updated_at?: string;
  last_refresh?: string;
  next_retry_after?: string;
  path?: string;
  id_token?: { chatgpt_account_id?: string; plan_type?: string };
  priority?: number;
  note?: string;
  weight?: number;
  websockets?: boolean;
  request_retry?: number;
  siwc_bind_supported?: boolean;
  use_siwc?: boolean;
  siwc_bound?: boolean;
  siwc_expires_at?: string;
};

export type CredentialList = { observed_at: string; credentials: Credential[] };

export const listCredentials = (signal?: AbortSignal) =>
  request<CredentialList>(routes.listCredentials, { signal });

/** A write goes on only while the stored document is the one the page showed. */
const ifMatch = (hash: string | undefined): Record<string, string> =>
  hash ? { "If-Match": `"${hash}"` } : {};

/** The names saved, and each file refused beside them; an upload that saves none is an error. */
type UploadResult = { saved: string[]; failed: { name: string; code: string; detail: string }[] };

/** `replaces` is the hash of the document that one file replaces; without it every file is new. */
export function uploadCredentials(files: File[], replaces?: string) {
  const form = new FormData();
  for (const file of files) form.append("file", file, file.name);
  const headers = replaces ? ifMatch(replaces) : { "If-None-Match": "*" };
  return request<UploadResult>(routes.uploadCredentials, { body: form, headers });
}

const named = (a: Credential) => ({ id: a.id, document_hash: a.document_hash });

/** Deletes the documents of `accounts`, or none of them when one is not as it was shown. */
export const deleteCredentials = (accounts: Credential[]) =>
  request<unknown>(routes.batchCredentials, { body: { deletions: accounts.map(named) } });

/** Switches `accounts` off or on, or none of them when one is not as it was shown. */
export const switchCredentials = (accounts: Credential[], disabled: boolean) =>
  request<unknown>(routes.batchCredentials, {
    body: { updates: accounts.map((a) => ({ ...named(a), disabled })) },
  });

/** The credential file as saved. */
export const downloadCredential = (id: string, signal?: AbortSignal) =>
  request<Blob>(routes.downloadCredential, { params: { id }, signal, as: "blob" });

/**
 * The parts of one credential to change. Every key is written as given; null deletes weight and
 * request_retry.
 */
export type CredentialFields = {
  note?: string;
  priority?: number | null;
  weight?: number | null;
  request_retry?: number | null;
  [field: string]: unknown;
};

/** The request settings of one account, which the list leaves out, with every secret masked. */
export type CredentialSettings = Pick<
  Schemas["CredentialDetail"],
  "prefix" | "excluded_models" | "proxy_url" | "headers"
>;

export const updateCredential = (a: Credential, fields: CredentialFields) =>
  request<Credential & CredentialSettings>(routes.updateCredential, {
    params: { id: a.id },
    headers: ifMatch(a.document_hash),
    body: fields,
  });

export const refreshCredential = (id: string) =>
  request<Credential>(routes.refreshCredential, { params: { id } });

/** Has the server ask the provider now; the list tells the answer from then on. */
export const fetchQuota = (id: string) => request<unknown>(routes.fetchQuota, { params: { id } });

export type CredentialModel = Schemas["CredentialModel"];

/** One account with its own request settings, which the list leaves out. */
export const readCredential = (id: string, signal?: AbortSignal) =>
  request<Schemas["CredentialDetail"]>(routes.readCredential, { params: { id }, signal });

/** The models of an account, those excluded from it marked; none while it is disabled. */
export const listCredentialModels = (id: string, signal?: AbortSignal) =>
  request<Schemas["CredentialModels"]>(routes.listCredentialModels, { params: { id }, signal });

export type CredentialTest = Schemas["CredentialTestResult"];

/**
 * Sends the provider one real request with this account; without a `model` the server chooses one.
 * An aborted call ends the request, and a refusal by the provider is a result, not an error.
 */
export const testCredential = (id: string, model: string, signal: AbortSignal) =>
  request<CredentialTest>(routes.testCredential, {
    params: { id },
    body: model ? { model } : {},
    signal,
  });

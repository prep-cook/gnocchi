// Every Management API route the dashboard calls, in the router's path syntax. tools/check-api.mjs
// compares this table with contract/openapi.json, so it must stay a plain object literal with no
// imports.
type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Route = { readonly method: Method; readonly path: string };

export const routes = {
  apiVersions: { method: "GET", path: "/admin" },

  signIn: { method: "POST", path: "/admin/v0/session" },
  checkSession: { method: "GET", path: "/admin/v0/session" },
  signOut: { method: "DELETE", path: "/admin/v0/session" },
  startPasskeySignIn: { method: "POST", path: "/admin/v0/session/passkey/options" },
  finishPasskeySignIn: { method: "POST", path: "/admin/v0/session/passkey/finish" },

  listPasskeys: { method: "GET", path: "/admin/v0/passkeys" },
  startPasskey: { method: "POST", path: "/admin/v0/passkeys/register/options" },
  finishPasskey: { method: "POST", path: "/admin/v0/passkeys/register/finish" },
  deletePasskey: { method: "DELETE", path: "/admin/v0/passkeys/{id}" },

  readConfig: { method: "GET", path: "/admin/v0/config/effective" },
  applyConfig: { method: "POST", path: "/admin/v0/config/apply" },
  listRevisions: { method: "GET", path: "/admin/v0/config/revisions" },
  restoreRevision: { method: "POST", path: "/admin/v0/config/revisions/{rev}/restore" },
  listClientKeys: { method: "GET", path: "/admin/v0/config/resources/client-key" },
  exportConfig: { method: "GET", path: "/admin/v0/config/export" },
  importConfig: { method: "POST", path: "/admin/v0/config/import" },
  readResource: { method: "GET", path: "/admin/v0/config/resources/{kind}/{id}" },

  listCredentials: { method: "GET", path: "/admin/v0/credentials" },
  uploadCredentials: { method: "POST", path: "/admin/v0/credentials" },
  readCredential: { method: "GET", path: "/admin/v0/credentials/{id}" },
  updateCredential: { method: "PATCH", path: "/admin/v0/credentials/{id}" },
  batchCredentials: { method: "POST", path: "/admin/v0/credentials/batch" },
  downloadCredential: { method: "GET", path: "/admin/v0/credentials/{id}/download" },
  refreshCredential: { method: "POST", path: "/admin/v0/credentials/{id}/refresh" },
  resetCooldown: { method: "POST", path: "/admin/v0/credentials/{id}/cooldown/reset" },
  listCredentialModels: { method: "GET", path: "/admin/v0/credentials/{id}/models" },
  testCredential: { method: "POST", path: "/admin/v0/credentials/{id}/test" },
  fetchQuota: { method: "POST", path: "/admin/v0/credentials/{id}/quota/fetch" },

  listModelDefinitions: { method: "GET", path: "/admin/v0/models/definitions" },

  latestVersion: { method: "GET", path: "/admin/v0/server/latest-version" },

  callProvider: { method: "POST", path: "/admin/v0/probes" },

  apiKeyUsage: { method: "GET", path: "/admin/v0/usage/upstream-keys" },
  resetKeyCooldown: {
    method: "POST",
    path: "/admin/v0/usage/upstream-keys/{provider}/{auth_index}/cooldown/reset",
  },
  clientKeyUsage: { method: "GET", path: "/admin/v0/usage/client-keys" },
  usageCosts: { method: "GET", path: "/admin/v0/usage/costs" },
  modelPrices: { method: "GET", path: "/admin/v0/model-prices" },
  drainUsageQueue: { method: "POST", path: "/admin/v0/usage/queue/drain" },
  readLogs: { method: "GET", path: "/admin/v0/logs" },
  clearLogs: { method: "DELETE", path: "/admin/v0/logs" },
  listErrorLogs: { method: "GET", path: "/admin/v0/logs/errors" },
  downloadErrorLog: { method: "GET", path: "/admin/v0/logs/errors/{name}" },
  readRequestLog: { method: "GET", path: "/admin/v0/logs/requests/{id}" },

  startSignIn: { method: "POST", path: "/admin/v0/sign-ins" },
  readSignIn: { method: "GET", path: "/admin/v0/sign-ins/{id}" },
  cancelSignIn: { method: "DELETE", path: "/admin/v0/sign-ins/{id}" },
  submitCallback: { method: "POST", path: "/admin/v0/sign-ins/{id}/callback" },
  importCredential: { method: "POST", path: "/admin/v0/credentials/imports" },
} as const satisfies Record<string, Route>;

// Routes outside the Management API, which take no management key, relative to the page's base.
// tools/check-api.mjs finds each in contract/public-routes.json.
export const publicRoutes = {
  healthz: { method: "GET", path: "/healthz" },
  // Asked with a client key, as a tool asks.
  listClientModels: { method: "GET", path: "/v1/models" },
  // A client key asks for its own standing, from the sign-in page.
  keyUsage: { method: "GET", path: "/v1/key/usage" },
} as const satisfies Record<string, Route>;

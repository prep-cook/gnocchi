import { request } from "./client.ts";
import {
  applyResourceOperations,
  ConfigChangedError,
  isUsableSecret,
  revealResource,
} from "./config.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

/** When a limit starts anew: never, or each day, week or month. */
export type Reset = "never" | "day" | "week" | "month";

/** What the server stores of a client key. Only the key is required. */
export type ClientKeySpec = {
  key: string;
  disabled?: boolean;
  "expires-at"?: string;
  limit?: { tokens: number; reset?: Reset };
};

/** Where one key stands: what it used of its limit, and whether the server serves it. */
export type ClientKeyUsage = components["schemas"]["ClientKeyUsage"];

export type ClientKey = {
  id: string;
  ord: number;
  rev: number;
  spec: ClientKeySpec;
  /** The operator's name for the key; empty when it has none. */
  description?: string;
  /** An ellipsis and the key's last four characters, the server's way to tell keys apart. */
  masked_key: string;
};

export const listClientKeys = (signal?: AbortSignal) =>
  request<{ resources: ClientKey[] }>(routes.listClientKeys, { signal });

export async function clientKeyUsage(signal?: AbortSignal) {
  const { client_keys } = await request<components["schemas"]["ClientKeys"]>(
    routes.clientKeyUsage,
    { signal },
  );
  return client_keys;
}

/** Resolves with the new key's id. */
export async function createClientKey(spec: ClientKeySpec, description = "") {
  if (!isUsableSecret(spec.key)) throw new ConfigChangedError("client-key");
  const id = crypto.randomUUID();
  const named = description ? { description } : {};
  await applyResourceOperations([
    { op: "put", kind: "client-key", id, spec, ...named, if_absent: true },
  ]);
  return id;
}

/**
 * Stores a key's settings and its name, which an empty string removes. A patch changes only `spec`,
 * so this is a put of the whole spec, whose masked key the server keeps, at the revision it was
 * read.
 */
export const saveClientKey = (resource: ClientKey, spec: ClientKeySpec, description: string) =>
  applyResourceOperations([
    {
      op: "put",
      kind: "client-key",
      id: resource.id,
      spec,
      description,
      if_rev: resource.rev,
    },
  ]);

export const deleteClientKey = (resource: ClientKey) =>
  applyResourceOperations([
    { op: "delete", kind: "client-key", id: resource.id, if_rev: resource.rev },
  ]);

const keyOf = (spec: unknown): unknown =>
  spec && typeof spec === "object" && "key" in spec ? spec.key : undefined;

export async function revealClientKey(id: string): Promise<string> {
  const resource = await revealResource("client-key", id);
  const key = keyOf(resource.spec);
  if (!isUsableSecret(key)) throw new ConfigChangedError(`client-key/${id}`);
  return key;
}

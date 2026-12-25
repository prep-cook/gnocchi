import { request } from "./client.ts";
import {
  applyResourceOperations,
  ConfigChangedError,
  isUsableSecret,
  revealResource,
} from "./config.ts";
import { routes } from "./routes.ts";

export type ClientKey = {
  id: string;
  ord: number;
  rev: number;
  spec: { key: string };
  /** The operator's name for the key; empty when it has none. */
  description?: string;
  /** An ellipsis and the key's last four characters, the server's way to tell keys apart. */
  masked_key?: string;
};

export const listClientKeys = (signal?: AbortSignal) =>
  request<{ resources: ClientKey[] }>(routes.listClientKeys, { signal });

/** Resolves with the new key's id. */
export async function createClientKey(key: string, description = "") {
  if (!isUsableSecret(key)) throw new ConfigChangedError("client-key");
  const id = crypto.randomUUID();
  const named = description ? { description } : {};
  await applyResourceOperations([
    { op: "put", kind: "client-key", id, spec: { key }, ...named, if_absent: true },
  ]);
  return id;
}

/**
 * Sets or, with an empty string, removes the name. A patch changes only `spec`, so this is a put of
 * the listed spec, whose masked key the server keeps, at the revision it was read.
 */
export const renameClientKey = (resource: ClientKey, description: string) =>
  applyResourceOperations([
    {
      op: "put",
      kind: "client-key",
      id: resource.id,
      spec: resource.spec,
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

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
  /** Newer servers only: the operator's name for the key, and its first and last characters. */
  label?: string;
  masked_key?: string;
};

export const listClientKeys = (signal?: AbortSignal) =>
  request<{ resources: ClientKey[] }>(routes.listClientKeys, { signal });

/** Resolves with the new key's id. */
export async function createClientKey(key: string) {
  if (!isUsableSecret(key)) throw new ConfigChangedError("client-key");
  const id = crypto.randomUUID();
  await applyResourceOperations([
    { op: "put", kind: "client-key", id, spec: { key }, if_absent: true },
  ]);
  return id;
}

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

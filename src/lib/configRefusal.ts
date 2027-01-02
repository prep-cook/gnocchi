import { ApiError } from "./api/client.ts";

/**
 * The keys from the top of the config to the value that `error` refused; undefined where the
 * server does not say. Its pointer starts at a resource, which is a section of the config for a
 * `setting`; for any other kind the keys start with the kind and the id.
 */
export function refusedKeys(error: unknown): string[] | undefined {
  if (!(error instanceof ApiError) || !error.resource || error.pointer === undefined)
    return undefined;
  const [kind, id] = error.resource.split("/");
  const [, ...inside] = error.pointer
    .split("/")
    .map((key) => key.replaceAll("~1", "/").replaceAll("~0", "~"));
  return kind === "setting" ? [id, ...inside] : [kind, id, ...inside];
}

/**
 * The path inside `value`, as it was sent for the config path `path`, to what `error` refused, such
 * as `ice-servers.0.urls`. Empty where the server does not say, or refused something outside it.
 */
export function refusedField(error: unknown, path: string, value: unknown): string {
  const keys = refusedKeys(error) ?? [];
  if (path === "model-routers" && keys[0] === "router" && Array.isArray(value)) {
    const [, id, ...inside] = keys;
    const routers = value as ({ "@id"?: string; name?: string } | null)[];
    // Every id is tried before any name, since one router's name may be another's id.
    const byId = routers.findIndex((router) => router?.["@id"] === id);
    const at = byId < 0 ? routers.findIndex((router) => router?.name === id) : byId;
    return at < 0 ? "" : [at, ...inside].join(".");
  }
  const parts = path.split("/");
  return parts.every((part, i) => part === keys[i]) ? keys.slice(parts.length).join(".") : "";
}

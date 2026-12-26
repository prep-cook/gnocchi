import { absent, configPath, storedValue } from "../configPath.ts";
import { ApiError, request } from "./client.ts";
import type { components } from "./openapi.gen.ts";
import { routes } from "./routes.ts";

/**
 * The effective config tree, including stable `@id` fields on providers and routers. `@revision` is
 * the revision the answer showed, added by `readConfig`.
 */
export type Config = {
  "config-version"?: number;
  "@revision"?: number;
  [section: string]: unknown;
};
export type ConfigChange = {
  path: string;
  before: unknown;
  next: unknown;
  unset?: unknown;
  /** The providers this writes over, and the revision that was shown: see `providerCheck`. */
  providers?: { id: string; shown: number | undefined }[];
};
export type ConfigOperation =
  | { op: "check"; kind: "provider"; id: string; revisions: number[] }
  | { op: "set"; path: string; value: unknown; expect: unknown }
  | { op: "unset"; path: string; expect: unknown };
export type ConfigApplyResult = {
  revision: number;
  written: boolean;
  changes: unknown[];
  restart_required: boolean;
};
/** `before` is the revision the write was made over, which an undo restores. */
export type ConfigWrite = ConfigApplyResult & { before: number };

export async function readConfig(signal?: AbortSignal): Promise<Config> {
  let revision = 0;
  const onHeaders = (headers: Headers) => {
    revision = Number(headers.get("x-ck-revision"));
  };
  const config = await request<Config>(routes.readConfig, { signal, onHeaders });
  return revision ? { ...config, "@revision": revision } : config;
}

/** One effective value. Only a missing key uses `fallback`; a stored `null` stays `null`. */
export async function readConfigValue<T = unknown>(
  path: string,
  options: { signal?: AbortSignal; fallback?: T } = {},
): Promise<T> {
  configPath(path);
  const value = storedValue(await readConfig(options.signal), path);
  if (value !== absent) return value as T;
  if ("fallback" in options) return options.fallback as T;
  throw new ApiError(`Config value ${path} not found`, 404, "not_found", routes.readConfig);
}

/**
 * Nothing was written: a value on the server is no longer the one the page showed. `path` is the
 * one the server names, or every path of the write when it names none.
 */
export class ConfigChangedError extends Error {
  readonly path: string;
  constructor(path: string) {
    super(`Config value ${path} changed on the server`);
    this.path = path;
  }
}

/** The resource revision of a provider not written since `shown`; null when it was, or is gone. */
export async function providerRevision(id: string, shown = Infinity) {
  const resource = await readResource("provider", id).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  return resource && resource.rev <= shown ? resource.rev : null;
}

/**
 * The condition that a provider is still the one shown. `expect` cannot say it: the server compares
 * keys and headers as `$secret` and drops `auth_index`, so an exchanged key looks the same. Its
 * resource revision moves with every change. `rev` is that revision where the caller has read it.
 */
async function providerCheck(
  { id, shown }: NonNullable<ConfigChange["providers"]>[number],
  path: string,
  rev?: number,
): Promise<ConfigOperation> {
  const now = rev ?? (await providerRevision(id, shown));
  if (now === null) throw new ConfigChangedError(path);
  return { op: "check", kind: "provider", id, revisions: [now] };
}

/**
 * Apply every change atomically against its shown baseline. `absent` as `next` removes a key;
 * as `before` it expects the absent default (`unset`, or null). The server also treats absent
 * values as equal to null, [] and {}. Keep stable `@id` fields in list values. `read` holds, by id,
 * the revisions of providers that the caller has just read and found unchanged.
 */
export async function replaceConfigValues(
  changes: readonly ConfigChange[],
  read?: ReadonlyMap<string, number>,
): Promise<ConfigWrite> {
  const ops = changes.map(({ path, before, next, unset = null }): ConfigOperation => {
    const expect =
      before === absent || before === undefined ? (unset === absent ? null : unset) : before;
    const field = configPath(path);
    return next === absent
      ? { op: "unset", path: field, expect }
      : { op: "set", path: field, value: next, expect };
  });
  const checks = await Promise.all(
    changes.flatMap(({ providers = [], path }) =>
      providers.map((p) => providerCheck(p, path, read?.get(p.id))),
    ),
  );
  return applyOperations([...checks, ...ops], changes.map(({ path }) => path).join(", "));
}

export function replaceConfigValue(path: string, before: unknown, next: unknown, unset?: unknown) {
  return replaceConfigValues([{ path, before, next, unset }]);
}

export type ExportResource = {
  kind: string;
  id: string;
  ord: number;
  spec: unknown;
};
export type ConfigResource = ExportResource & { rev: number };

export const readResource = (kind: string, id: string, signal?: AbortSignal) =>
  request<ConfigResource>(routes.readResource, { params: { kind, id }, signal });

export function applyResourceOperations(
  ops: { kind: string; id: string; [field: string]: unknown }[],
) {
  return applyOperations(ops, ops.map(({ kind, id }) => `${kind}/${id}`).join(", "));
}

/** The global revision an apply has to name; each operation carries its own condition. */
export async function configRevision() {
  const { revisions } = await request<{ revisions: { rev: number }[] }>(routes.listRevisions, {
    query: { limit: 1 },
  });
  return revisions[0]?.rev ?? 0;
}

async function applyOperations(ops: unknown[], path: string): Promise<ConfigWrite> {
  const ifMatch = await configRevision();
  try {
    const receipt = await request<ConfigApplyResult>(routes.applyConfig, {
      body: { ops },
      ifMatch,
    });
    return { ...receipt, before: ifMatch };
  } catch (error) {
    if (error instanceof ApiError && error.status === 412)
      throw new ConfigChangedError(error.pointer?.replace(/^\//, "") ?? path);
    throw error;
  }
}

/**
 * Puts back the values of revision `rev`, over revision `ifMatch` only. History holds no secrets,
 * so each one keeps the value stored now.
 */
export const restoreRevision = (rev: number, ifMatch: number, dryRun = false) =>
  request<ConfigReceipt>(routes.restoreRevision, {
    params: { rev: String(rev) },
    query: { dry_run: dryRun || undefined },
    ifMatch,
  });

export type ConfigReceipt = components["schemas"]["ConfigReceipt"];

/** Every resource as the server exports it, with `$secret` in place of each secret. */
export const exportConfig = () =>
  request<components["schemas"]["ConfigExport"]>(routes.exportConfig);

/** The same export as the server's own bytes, so that no number is rounded on the way to a file. */
export const exportConfigFile = () => request<Blob>(routes.exportConfig, { as: "blob" });

/**
 * Replaces the whole configuration with an export, over revision `ifMatch` only; `dryRun` only
 * answers what that would change. `file` is the export's JSON text, sent as it is.
 */
export const importConfig = (file: string, ifMatch: number, dryRun = false) =>
  request<ConfigReceipt>(routes.importConfig, {
    body: new Blob([file]),
    query: { dry_run: dryRun || undefined },
    ifMatch,
  });

export const replaceResource = (resource: ConfigResource, spec: unknown) =>
  applyResourceOperations([
    { op: "put", kind: resource.kind, id: resource.id, spec, if_rev: resource.rev },
  ]);

export const patchResource = (resource: ConfigResource, patch: unknown) =>
  applyResourceOperations([
    { op: "patch", kind: resource.kind, id: resource.id, patch, if_rev: resource.rev },
  ]);

/** Only call in response to an explicit reveal/use action; never cache the plaintext export. */
async function revealResources(kind: string): Promise<ExportResource[]> {
  const exported = await request<{ resources: ExportResource[] }>(routes.exportConfig, {
    query: { include_secrets: "true" },
  });
  return exported.resources.filter((entry) => entry.kind === kind);
}

/** Only call in response to an explicit reveal/use action; never cache it. */
export async function revealResource(kind: string, id: string): Promise<ExportResource> {
  const resource = (await revealResources(kind)).find((entry) => entry.id === id);
  if (!resource) throw new ConfigChangedError(`${kind}/${id}`);
  return resource;
}

export const isUsableSecret = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value !== "$secret";

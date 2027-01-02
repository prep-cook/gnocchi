import type { Config } from "../../lib/api/config.ts";
import { absent, storedValue } from "../../lib/configPath.ts";
import { nanoseconds } from "../../lib/duration.ts";
import type { MessageKey } from "../../lib/i18n.ts";
import { isPasskeyOrigin } from "../../lib/passkeyOrigin.ts";
import { dottedProxy, isMaskedProxy, isProxyAddress } from "../../lib/proxyAddress.ts";
import { strategies } from "../../lib/routing.ts";

/** The cards of each group of settings, by task, not by config section. */
export const cards = {
  routing: ["accounts", "retry", "cooldown", "quota"],
  access: ["management", "keyLookup", "passkeys"],
  network: ["listen", "https", "proxies"],
  requests: ["connection"],
  logs: ["appLog", "records", "prices"],
} as const;
export type Group = keyof typeof cards;
type Card = (typeof cards)[Group][number];
export const groups = Object.keys(cards) as Group[];

type Unit = "seconds" | "megabytes" | "bytes" | "rounds" | "accounts";

type Base = {
  /** Config key path, as the Management API writes it. */
  path: string;
  card: Card;
  /** The server reads it at start only (docs/CONFIGURATION.md). */
  restart?: true;
};

export type Setting = Base &
  (
    | { kind: "switch"; fallback: boolean }
    | { kind: "number"; fallback: number; min?: number; max?: number; units?: Unit }
    | {
        kind: "text";
        fallback: string;
        format?: "duration" | "proxy" | "origin";
        placeholder?: string;
      }
    | { kind: "list"; fallback: string[] }
    | { kind: "choice"; fallback: string; options: readonly string[] }
  );

/**
 * Every setting with a control, with the value the server uses when it is absent
 * (docs/CONFIGURATION.md). Other sections are edited as JSON.
 */
export const settings: readonly Setting[] = [
  {
    path: "routing/strategy",
    card: "accounts",
    kind: "choice",
    fallback: "random",
    options: strategies,
  },
  { path: "routing/session-affinity", card: "accounts", kind: "switch", fallback: true },
  {
    path: "routing/session-affinity-ttl",
    card: "accounts",
    kind: "text",
    fallback: "1h",
    format: "duration",
  },
  {
    path: "routing/retry/request-retry",
    card: "retry",
    kind: "number",
    fallback: 0,
    min: 0,
    units: "rounds",
  },
  {
    path: "routing/retry/max-retry-credentials",
    card: "retry",
    kind: "number",
    fallback: 0,
    min: 0,
    units: "accounts",
  },
  {
    path: "routing/retry/max-retry-interval",
    card: "retry",
    kind: "number",
    fallback: 0,
    min: 0,
    units: "seconds",
  },
  { path: "routing/cooldown/disable-cooling", card: "cooldown", kind: "switch", fallback: false },
  {
    path: "routing/cooldown/transient-error-cooldown-seconds",
    card: "cooldown",
    kind: "number",
    fallback: 0,
    units: "seconds",
  },
  {
    path: "routing/cooldown/save-cooldown-status",
    card: "cooldown",
    kind: "switch",
    fallback: false,
  },
  { path: "oauth/auto-quota", card: "quota", kind: "switch", fallback: true },
  { path: "management/allow-remote", card: "management", kind: "switch", fallback: false },
  { path: "management/allowed-hosts", card: "management", kind: "list", fallback: [] },
  { path: "management/disable-control-panel", card: "management", kind: "switch", fallback: false },
  {
    path: "management/passkey-origin",
    card: "passkeys",
    kind: "text",
    fallback: "",
    format: "origin",
  },
  { path: "access/show-account-quota", card: "keyLookup", kind: "switch", fallback: false },
  { path: "server/host", card: "listen", kind: "text", fallback: "", restart: true },
  {
    path: "server/port",
    card: "listen",
    kind: "number",
    fallback: 8317,
    min: 0,
    max: 65535,
    restart: true,
  },
  { path: "server/tls/enable", card: "https", kind: "switch", fallback: false, restart: true },
  { path: "server/tls/cert", card: "https", kind: "text", fallback: "", restart: true },
  { path: "server/tls/key", card: "https", kind: "text", fallback: "", restart: true },
  { path: "server/trusted-proxies", card: "proxies", kind: "list", fallback: [], restart: true },
  { path: "requests/proxy-url", card: "connection", kind: "text", fallback: "", format: "proxy" },
  {
    path: "requests/tls-handshake-timeout-seconds",
    card: "connection",
    kind: "number",
    fallback: 0,
    min: 0,
    units: "seconds",
  },
  {
    path: "server/max-request-body-bytes",
    card: "connection",
    kind: "number",
    fallback: 0,
    units: "bytes",
  },
  {
    path: "observability/logs/logging-to-file",
    card: "appLog",
    kind: "switch",
    fallback: false,
  },
  {
    path: "observability/logs/logs-max-total-size-mb",
    card: "appLog",
    kind: "number",
    fallback: 0,
    min: 0,
    units: "megabytes",
  },
  { path: "observability/logs/request-log", card: "records", kind: "switch", fallback: false },
  {
    path: "observability/usage/usage-statistics-enabled",
    card: "records",
    kind: "switch",
    fallback: false,
  },
  {
    path: "models/prices",
    card: "prices",
    kind: "text",
    fallback: "",
    placeholder: "models.dev",
  },
];

export const settingsOf = (card: Card) => settings.filter((s) => s.card === card);

/** The group a setting stands in. */
export const groupOf = (setting: Setting) =>
  groups.find((g) => (cards[g] as readonly Card[]).includes(setting.card)) ?? groups[0];

type SettingId = MessageKey extends infer K
  ? K extends `config.label.${infer Id}`
    ? Id
    : never
  : never;

/** A setting's name in the message catalog: its last path segment in camel case. */
export const settingId = (setting: Setting) =>
  setting.path
    .slice(setting.path.lastIndexOf("/") + 1)
    .replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()) as SettingId;

/** A draft holds only the settings the operator changed, by path. */
export type Draft = Readonly<Record<string, unknown>>;

/** The value a control shows: the draft's, else the stored value, else the server default. */
export function shown(config: Config, setting: Setting, draft: Draft): unknown {
  if (Object.hasOwn(draft, setting.path)) return draft[setting.path];
  const stored = storedValue(config, setting.path);
  return stored === absent || stored === null ? setting.fallback : stored;
}

/** The server keeps 63 bits of nanoseconds, reads more than that as 1h, and less than 1s as 1s or 1h. */
function isDuration(value: string) {
  const total = nanoseconds(value);
  return total !== null && total >= 1e9 && total < 2 ** 63;
}

const formats = {
  duration: isDuration,
  // The server gives a stored password to no other proxy.
  proxy: (value: string) => isProxyAddress(value) && !isMaskedProxy(value),
  origin: (value: string) => value === "" || isPasskeyOrigin(value),
};

/** Whether the server accepts a drafted value; the control says why when it does not. */
export function isValid(setting: Setting, value: unknown): boolean {
  if (setting.kind === "text")
    return !setting.format || (typeof value === "string" && formats[setting.format](value.trim()));
  if (setting.kind !== "number") return true;
  const { min = -Infinity, max = Infinity } = setting;
  return Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max;
}

/** The files that HTTPS, switched on, still lacks: the server does not start again without both. */
export function missingFiles(config: Config, draft: Draft): Setting[] {
  const [enable, ...files] = settingsOf("https");
  if (shown(config, enable, draft) !== true) return [];
  return files.filter((file) => !String(shown(config, file, draft)).trim());
}

/**
 * The settings whose drafted value differs from the stored value; drafting a value back to
 * what is saved is no change. An unset key counts as its default, so choosing the default writes
 * nothing.
 */
export function changes(config: Config, draft: Draft, baseline: Draft = {}) {
  return settings.flatMap((setting) => {
    if (!Object.hasOwn(draft, setting.path)) return [];
    const stored = Object.hasOwn(baseline, setting.path)
      ? baseline[setting.path]
      : storedValue(config, setting.path);
    const before = stored === absent || stored === null ? setting.fallback : stored;
    const after = draft[setting.path];
    return JSON.stringify(before) === JSON.stringify(after)
      ? []
      : [{ setting, before: stored, after }];
  });
}

export type Change = ReturnType<typeof changes>[number];

/**
 * The setting that a refused save of `list` is about: the one that `keys` (see `refusedKeys`) lead
 * to, or without them the only one changed.
 */
export function refusedSetting(keys: readonly string[] | undefined, list: readonly Change[]) {
  if (!keys) return list.length === 1 ? list[0].setting : undefined;
  return settings.find(({ path }) => path.split("/").every((part, i) => part === keys[i]));
}

/**
 * Whether saving `list` leaves management unreachable under `host` (`location.host`), by the
 * server's rule: IP addresses and localhost always pass; an entry
 * without a port covers every port, and a browser leaves a default port out of `host`.
 */
export function locksOut(list: readonly Change[], host: string): boolean {
  const change = list.find((c) => c.setting.path === "management/allowed-hosts");
  if (!change) return false;
  const current = host.toLowerCase();
  const name = current.replace(/:\d*$/, "");
  if (name.startsWith("[") || name === "localhost" || /^(\d+\.){3}\d+$/.test(name)) return false;
  return !(change.after as string[]).some((entry) =>
    [current, name, ...(current === name ? [`${name}:443`, `${name}:80`] : [])].includes(
      entry.toLowerCase(),
    ),
  );
}

/**
 * Whether saving `list` takes a name off the allowed hosts. A reverse proxy may send another name
 * than the browser's, which `locksOut` cannot know.
 */
export function removesHost(list: readonly Change[]): boolean {
  const change = list.find((c) => c.setting.path === "management/allowed-hosts");
  const names = (value: unknown) =>
    Array.isArray(value) ? value.map((name) => String(name).toLowerCase()) : [];
  const left = names(change?.after);
  return names(change?.before).some((name) => !left.includes(name));
}

/** A drafted value as the review shows it, a password typed into a proxy as dots. */
function reviewed(setting: Setting, value: unknown) {
  const isProxy = setting.kind === "text" && setting.format === "proxy";
  return JSON.stringify(isProxy && typeof value === "string" ? dottedProxy(value) : value);
}

/** The changes as a diff, one key per line pair in dotted form, as the review shows them. */
export function diffText(list: readonly Change[], unset: string) {
  return list
    .flatMap(({ setting, before, after }) => {
      const key = setting.path.replaceAll("/", ".");
      return [
        before === absent ? `-${key}: ${unset}` : `-${key}: ${JSON.stringify(before)}`,
        `+${key}: ${reviewed(setting, after)}`,
      ];
    })
    .join("\n");
}

type DraftState = { values: Draft; baseline: Draft };

/** Only the settings that differ from their baseline, so one put back is not written later. */
function changedOnly(config: Config, { values, baseline }: DraftState): DraftState {
  const paths = changes(config, values, baseline).map(({ setting }) => setting.path);
  const pick = (from: Draft) => Object.fromEntries(paths.map((path) => [path, from[path]]));
  return { values: pick(values), baseline: pick(baseline) };
}

/**
 * The draft after a save that failed. When the server refused it (412), what the operator typed
 * stays, and the values the server holds now become what it is compared and saved against.
 */
export function draftAfterFailure(isRefused: boolean, config: Config, draft: DraftState) {
  if (!isRefused) return draft;
  const { values } = draft;
  const baseline = Object.fromEntries(
    Object.keys(values).map((path) => [path, storedValue(config, path)]),
  );
  return changedOnly(config, { values, baseline });
}

export function editDraft(
  config: Config,
  draft: Draft,
  path: string,
  value: unknown,
  baseline: Draft = {},
) {
  return changedOnly(config, {
    values: { ...draft, [path]: value },
    baseline: Object.hasOwn(baseline, path)
      ? baseline
      : { ...baseline, [path]: storedValue(config, path) },
  });
}

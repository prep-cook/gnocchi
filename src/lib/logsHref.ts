// The address of the logs: the open tab, that tab's filter and the open row.

export const logTabs = ["live", "app", "errors"] as const;
export type LogTab = (typeof logTabs)[number];

/**
 * `filter` is a word of the tab's filter, or on the live tab the `entryId` of the key group or the
 * `accountFilter` of the account whose requests are shown. The search is never here: a pasted key would land in the browser's history.
 */
type LogsView = { tab?: LogTab; filter?: string; open?: string };

const ACCOUNT = "account:";

/** The live tab's filter for the requests of one account. */
export const accountFilter = (authIndex: string) => `${ACCOUNT}${authIndex}`;

/** The account a filter names, else undefined. */
export const accountOfFilter = (filter: string | undefined) =>
  filter?.startsWith(ACCOUNT) ? filter.slice(ACCOUNT.length) : undefined;

export function logsHref({ tab = "live", filter, open }: LogsView = {}) {
  const query = new URLSearchParams({ view: "logs" });
  if (tab !== "live") query.set("tab", tab);
  if (filter) query.set("filter", filter);
  return `#activity${open ? `/${encodeURIComponent(open)}` : ""}?${query}`;
}

/** The words each tab's filter knows besides "all". */
const words: Record<LogTab, readonly string[]> = {
  live: ["failed"],
  app: ["warn", "error"],
  errors: [],
};

/** The filter an address asks of `tab`; undefined, which shows everything, for one it has not. */
export const logFilterOf = (tab: LogTab, value: string | undefined) =>
  value && (words[tab].includes(value) || (tab === "live" && value.includes(":")))
    ? value
    : undefined;

// Logs (`#activity?view=logs[&tab=app|errors]`): the live requests, the application log and the
// error logs; `#activity/<request ID or file>?view=logs` opens one beside the list, and `filter=`
// narrows the list.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { VStack } from "@astryxdesign/core/Layout";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useConfig, useCredentials, useIsOff } from "../../app/serverQueries.ts";
import { useHashParams, useHashRoute } from "../../app/useHashRoute.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import { providerName } from "../../components/keyFamilies.ts";
import { useWidth } from "../../components/useWidth.ts";
import { routes } from "../../lib/api/routes.ts";
import { credName } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { accountOfFilter, logFilterOf, logsHref, type LogTab } from "../../lib/logsHref.ts";
import { entriesOf, entryId } from "../../lib/providerGroups.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { useLogActions, PauseButton } from "./Actions.tsx";
import { AppLog } from "./AppLog.tsx";
import { ErrorFileDetails } from "./ErrorFile.tsx";
import { ErrorLogs } from "./ErrorLogs.tsx";
import { Filters, isTab } from "./Filters.tsx";
import { filesMatching, lineAt, shownLines, type LevelFilter } from "./lines.ts";
import { argOf, idOf, matching } from "./live.ts";
import { LiveRequests } from "./LiveRequests.tsx";
import { useErrorLogs, useLogTail } from "./queries.ts";
import { LineDetails, LiveDetails } from "./RequestDetails.tsx";
import { useLiveRequests } from "./useLiveRequests.ts";

const goTo = (href: string) => {
  location.hash = href;
};

/** The open tab and row, both in the hash. */
function useLogsRoute() {
  const [params] = useHashParams();
  const { arg } = useHashRoute();
  const tab: LogTab = isTab(params.tab) ? params.tab : "live";
  const filter = logFilterOf(tab, params.filter);
  // An opened or closed row keeps the filter; another tab has its own.
  const hrefOf = (open: string, at: LogTab = tab) =>
    logsHref({ tab: at, open, filter: at === tab ? filter : undefined });
  return { tab, arg, filter, hrefOf };
}

/** The account or key group the filter names, as it lists it, and the keys its requests carry. */
function useSource(filter: string | undefined) {
  const config = useConfig().data;
  const accounts = useCredentials().data?.credentials;
  const authIndex = accountOfFilter(filter);
  if (filter && authIndex) {
    const account = accounts?.find((a) => a.auth_index === authIndex);
    const label = account ? credName(account) : t("logs.request.account");
    return { value: filter, label, keys: new Set([authIndex]) };
  }
  const id = filter?.includes(":") ? filter : undefined;
  if (!id) return undefined;
  const entry =
    config &&
    entriesOf(config, undefined, (n) => t("providers.group.unnamed", { n }))
      .flatMap(([, entries]) => entries)
      .find((e) => e.group["@id"] && entryId(e) === id);
  const keys = new Set(entry?.keys.map(({ key }) => key.auth_index ?? ""));
  // A request whose key is unknown carries an empty one, and is not this group's.
  keys.delete("");
  // A group that is gone, or not read yet, is still named in the filter, by its provider.
  const family = id.slice(0, id.indexOf(":"));
  return { value: id, label: entry?.name ?? providerName(family), keys };
}

/** When the details close and take focus with them, focus goes back to the row's link. */
function useFocusBack(arg: string) {
  const opened = useRef(arg);
  useEffect(() => {
    const was = opened.current;
    opened.current = arg;
    if (!was || arg) return;
    requestAnimationFrame(() => {
      // Only focus that the closing panel dropped; a move made on purpose stays.
      if (document.activeElement && document.activeElement !== document.body) return;
      document.querySelector<HTMLElement>(`a[data-log="${CSS.escape(was)}"]`)?.focus();
    });
  }, [arg]);
}

/** The search and the management calls switch; another tab starts the search over. */
function useFilters(tab: LogTab) {
  // Kept in memory: a pasted key fragment in the hash would land in the browser history.
  const [term, setTerm] = useState("");
  const [showsOwn, setShowsOwn] = useState(false);
  const [was, setWas] = useState(tab);
  if (was !== tab) {
    setWas(tab);
    setTerm("");
  }
  return { term, setTerm, showsOwn, toggleOwn: () => setShowsOwn((v) => !v) };
}

/** The records of the live view and the application log, filtered. */
function useRecords(
  { tab, filter }: ReturnType<typeof useLogsRoute>,
  keys: ReadonlySet<string> | undefined,
  isPaused: boolean,
  { term, showsOwn }: ReturnType<typeof useFilters>,
) {
  const isUsageOff = useIsOff("observability/usage/usage-statistics-enabled") === true;
  const isFileOff = useIsOff("observability/logs/logging-to-file") === true;
  const live = useLiveRequests({ isOpenTab: tab === "live", isPaused, isOff: isUsageOff });
  const tail = useLogTail(!isPaused, tab === "app" && !isFileOff);
  const lines = tail.data?.lines;
  const level: LevelFilter = filter === "warn" || filter === "error" ? filter : "";
  const shownLog = useMemo(
    () =>
      shownLines(lines ?? [], term, showsOwn, level)
        .slice()
        .reverse(),
    [lines, term, showsOwn, level],
  );
  const shownLive = matching(live.requests, term, filter === "failed", keys);
  return { live, shownLive, tail, shownLog, isUsageOff, isFileOff };
}

/** The rows the search and the filter leave of a list that has rows; else undefined. */
function useCount(
  { tab, filter }: ReturnType<typeof useLogsRoute>,
  { live, shownLive, tail, shownLog, isFileOff }: ReturnType<typeof useRecords>,
  term: string,
) {
  const files = useErrorLogs(tab === "errors").data;
  const isSearching = term.trim() !== "";
  if (!isSearching && !filter) return undefined;
  if (tab === "errors") return files?.length ? filesMatching(files, term).length : undefined;
  if (tab === "app") return !isFileOff && tail.data?.lines.length ? shownLog.length : undefined;
  return live.requests.length ? shownLive.length : undefined;
}

/** The open row's details. An ID this page holds no row for still shows the request's log. */
function panelOf(
  { tab, arg }: ReturnType<typeof useLogsRoute>,
  { live, tail }: ReturnType<typeof useRecords>,
  onClose: () => void,
) {
  if (!arg) return undefined;
  if (tab === "errors")
    return {
      label: t("logs.errors.panel"),
      content: <ErrorFileDetails key={arg} name={arg} onClose={onClose} />,
      onClose,
    };
  const request = tab === "live" ? live.requests.find((r) => argOf(r) === arg) : undefined;
  const line = tab === "app" ? lineAt(tail.data?.lines ?? [], arg) : undefined;
  const id = idOf(arg);
  if (!request && !line && !id) return undefined;
  return {
    label: t("logs.request.panel"),
    content: request ? (
      <LiveDetails request={request} onClose={onClose} />
    ) : (
      <LineDetails id={id} line={line} onClose={onClose} />
    ),
    onClose,
  };
}

type RowsProps = {
  route: ReturnType<typeof useLogsRoute>;
  records: ReturnType<typeof useRecords>;
  term: string;
  onStart: () => void;
  /** Absent while neither a search nor a filter narrows the list. */
  onClear: (() => void) | undefined;
};

/** The open tab's rows. */
function Rows({
  route: { tab, hrefOf },
  records,
  term,
  isPhone,
  onStart,
  onClear,
}: RowsProps & { isPhone: boolean }) {
  const isAvailable = useAvailable();
  if (tab === "errors")
    return <ErrorLogs term={term} isPhone={isPhone} hrefOf={hrefOf} onClear={onClear} />;
  if (tab === "app")
    return (
      <AppLog
        tail={records.tail}
        shown={records.shownLog}
        isOff={records.isFileOff}
        isPhone={isPhone}
        hrefOf={hrefOf}
        onClear={onClear}
      />
    );
  return (
    <LiveRequests
      live={records.live}
      shown={records.shownLive}
      isOff={records.isUsageOff}
      isPhone={isPhone}
      canStart={isAvailable(routes.drainUsageQueue)}
      onStart={onStart}
      hrefOf={hrefOf}
      onClear={onClear}
    />
  );
}

/** The rows, drawn as a phone's also where the side nav or the details leave them no more room. */
function Body(props: RowsProps) {
  const [ref, width] = useWidth();
  const isPhone = useMediaQuery(layout.phone) || (width > 0 && width < layout.logNarrowBelow);
  return (
    <VStack gap={roles.gap.section} ref={ref}>
      <Rows {...props} isPhone={isPhone} />
    </VStack>
  );
}

export default function Logs() {
  const route = useLogsRoute();
  const { tab, arg, filter, hrefOf } = route;
  const [, setParams] = useHashParams();
  const source = useSource(filter);
  const [isPaused, setPaused] = useState(false);
  const filters = useFilters(tab);
  const records = useRecords(route, source?.keys, isPaused, filters);
  useFocusBack(arg);
  const { isStarted, canResume } = records.live;
  const canPause = tab === "app" ? !records.isFileOff : isStarted || canResume;
  const isIdle = tab === "live" && canResume;
  const count = useCount(route, records, filters.term);
  const log = useLogActions(tab === "app", filters.showsOwn, filters.toggleOwn);
  const clear = () => {
    filters.setTerm("");
    setParams({ filter: undefined }, "replace");
  };
  const start = () => {
    setPaused(false);
    records.live.start();
  };
  return (
    <PageFrame
      title={t("logs.page.title")}
      secondary={tab === "app" ? log.actions : undefined}
      actions={
        canPause &&
        tab !== "errors" && (
          <PauseButton
            isPaused={isPaused || isIdle}
            onToggle={isIdle ? start : () => setPaused((p) => !p)}
          />
        )
      }
      toolbar={
        <Filters
          tab={tab}
          onTab={(next) => goTo(hrefOf("", next))}
          term={filters.term}
          onTerm={filters.setTerm}
          filter={filter ?? "all"}
          onFilter={(value) =>
            setParams({ filter: value === "all" ? undefined : value }, "replace")
          }
          source={source}
          count={count}
          onClear={clear}
        />
      }
      panel={panelOf(route, records, () => goTo(hrefOf("")))}
    >
      <Body
        route={route}
        records={records}
        term={filters.term}
        onStart={start}
        onClear={count === undefined ? undefined : clear}
      />
      {log.dialog}
    </PageFrame>
  );
}

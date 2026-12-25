// Logs (`#activity?view=logs[&tab=app|errors]`): the live requests, the application log and the
// error logs; `#activity/<request ID>?view=logs` opens one beside the list.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/Layout";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useIsOff } from "../../app/serverQueries.ts";
import { useHashParams, useHashRoute } from "../../app/useHashRoute.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { LogMenu, PauseButton } from "./Actions.tsx";
import { AppLog } from "./AppLog.tsx";
import { ErrorLogs } from "./ErrorLogs.tsx";
import { Filters, isTab, type TabId } from "./Filters.tsx";
import { lineAt, shownLines, type LevelFilter } from "./lines.ts";
import { argOf, matching } from "./live.ts";
import { LiveRequests } from "./LiveRequests.tsx";
import { useLogTail } from "./queries.ts";
import { LineDetails, LiveDetails } from "./RequestDetails.tsx";
import { useLiveRequests } from "./useLiveRequests.ts";

const goTo = (href: string) => {
  location.hash = href;
};

/** The open tab and row, both in the hash. */
function useLogsRoute() {
  const [params] = useHashParams();
  const { arg } = useHashRoute();
  const tab: TabId = isTab(params.tab) ? params.tab : "live";
  const hrefOf = (open: string, at: TabId = tab) =>
    `#activity${open ? `/${encodeURIComponent(open)}` : ""}?view=logs${at === "live" ? "" : `&tab=${at}`}`;
  return { tab, arg, hrefOf };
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

/** The search, the filter and the management calls switch; another tab starts over. */
function useFilters(tab: TabId) {
  // Kept in memory: a pasted key fragment in the hash would land in the browser history.
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState("all");
  const [showsOwn, setShowsOwn] = useState(false);
  const [was, setWas] = useState(tab);
  if (was !== tab) {
    setWas(tab);
    setTerm("");
    setFilter("all");
  }
  return { term, setTerm, filter, setFilter, showsOwn, toggleOwn: () => setShowsOwn((v) => !v) };
}

/** The records of the live view and the application log, filtered. */
function useRecords(tab: TabId, isPaused: boolean, filters: ReturnType<typeof useFilters>) {
  const { term, filter, showsOwn } = filters;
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
  const shownLive = matching(live.requests, term, filter === "failed");
  return { live, shownLive, tail, shownLog, isUsageOff, isFileOff };
}

/** The open row's details. An ID this page holds no row for still shows the request's log. */
function panelOf(
  { tab, arg }: ReturnType<typeof useLogsRoute>,
  { live, tail }: ReturnType<typeof useRecords>,
  onClose: () => void,
) {
  if (!arg || tab === "errors") return undefined;
  const request = tab === "live" ? live.requests.find((r) => argOf(r) === arg) : undefined;
  const line = tab === "app" ? lineAt(tail.data?.lines ?? [], arg) : undefined;
  const id = arg.startsWith("~") ? "" : arg;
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

/** The open tab's rows. */
function Body({
  route: { tab, hrefOf },
  records,
  term,
  onStart,
}: {
  route: ReturnType<typeof useLogsRoute>;
  records: ReturnType<typeof useRecords>;
  term: string;
  onStart: () => void;
}) {
  const isPhone = useMediaQuery(layout.phone);
  const isAvailable = useAvailable();
  if (tab === "errors") return <ErrorLogs term={term} isPhone={isPhone} />;
  if (tab === "app")
    return (
      <AppLog
        tail={records.tail}
        shown={records.shownLog}
        isOff={records.isFileOff}
        isPhone={isPhone}
        hrefOf={hrefOf}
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
    />
  );
}

export default function Logs() {
  const route = useLogsRoute();
  const { tab, arg, hrefOf } = route;
  const [isPaused, setPaused] = useState(false);
  const filters = useFilters(tab);
  const records = useRecords(tab, isPaused, filters);
  useFocusBack(arg);
  const canPause = tab === "app" ? !records.isFileOff : records.live.isStarted;
  const start = () => {
    setPaused(false);
    records.live.start();
  };
  return (
    <PageFrame
      title={t("logs.page.title")}
      actions={
        tab !== "errors" && (
          // One group, so on a phone the menu does not wrap away from pause.
          <HStack gap={2} vAlign="center">
            {tab === "app" && (
              <LogMenu showsOwn={filters.showsOwn} onToggleOwn={filters.toggleOwn} />
            )}
            {canPause && <PauseButton isPaused={isPaused} onToggle={() => setPaused((p) => !p)} />}
          </HStack>
        )
      }
      toolbar={
        <Filters
          tab={tab}
          onTab={(next) => goTo(hrefOf("", next))}
          term={filters.term}
          onTerm={filters.setTerm}
          filter={filters.filter}
          onFilter={filters.setFilter}
        />
      }
      panel={panelOf(route, records, () => goTo(hrefOf("")))}
    >
      <Body route={route} records={records} term={filters.term} onStart={start} />
    </PageFrame>
  );
}

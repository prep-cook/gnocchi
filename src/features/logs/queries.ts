import { useEffect, useState, useSyncExternalStore } from "react";
import { focusManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAvailable } from "../../app/useAvailable.ts";
import { downloadErrorLog, listErrorLogs, readLogs, readRequestLog } from "../../lib/api/logs.ts";
import { drainUsageQueue, type UsageRecord } from "../../lib/api/observability.ts";
import { routes } from "../../lib/api/routes.ts";
import { appendPage, shownPart, type Tail } from "./lines.ts";
import { drains } from "./live.ts";

export const logKeys = {
  tail: ["logs", "tail"] as const,
  requests: ["logs", "request"] as const,
  request: (id: string) => ["logs", "request", id] as const,
  errors: ["logs", "errors"] as const,
  errorFile: (name: string) => ["logs", "error-file", name] as const,
  queue: ["logs", "usage-queue"] as const,
  live: ["logs", "live"] as const,
};

const FOLLOW_MS = 3_000;
const PAGE_LINES = 300;

/**
 * The application log tail: each read asks only for lines after the last one this tab holds.
 * While following it is read every 3 s, paused while the tab is hidden and reread when it is
 * shown again; paused, it is read only where no read was made yet. While its page tab is not shown
 * (`isShown`, the Error logs tab is open, or the server writes no log file) it is not read either,
 * not even once on entry.
 */
export function useLogTail(isFollowing: boolean, isShown: boolean) {
  const client = useQueryClient();
  const isAvailable = useAvailable();
  const polls = isShown && isFollowing && isAvailable(routes.readLogs);
  return useQuery({
    queryKey: logKeys.tail,
    queryFn: async ({ signal }): Promise<Tail> => {
      const prev = client.getQueryData<Tail>(logKeys.tail);
      const page = await readLogs({ limit: PAGE_LINES, marker: prev?.cursor || undefined }, signal);
      return appendPage(prev, page);
    },
    enabled: ({ state }) => isShown && (isFollowing || state.status === "pending"),
    refetchInterval: polls ? FOLLOW_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: polls,
    staleTime: FOLLOW_MS,
  });
}

export const useRequestLog = (id: string) =>
  useQuery({
    queryKey: logKeys.request(id),
    queryFn: ({ signal }) => readRequestLog(id, signal),
    enabled: !!id,
  });

/** Read each time the error logs are chosen (`isShown`), not while the application log shows. */
export const useErrorLogs = (isShown: boolean) =>
  useQuery({
    queryKey: logKeys.errors,
    queryFn: async ({ signal }) => (await listErrorLogs(signal)).files,
    enabled: isShown,
  });

/** One error log: the file for the download, and the part of it that is shown. */
export const useErrorFile = (name: string) =>
  useQuery({
    queryKey: logKeys.errorFile(name),
    queryFn: async ({ signal }) => {
      const file = await downloadErrorLog(name, signal);
      return { file, ...(await shownPart(file)) };
    },
    // The server writes such a file once.
    staleTime: Infinity,
  });

const DRAIN_MS = 3_000;

/** Whether the browser tab is shown, as TanStack's focus manager tracks it. */
const useShown = () =>
  useSyncExternalStore(
    (changed) => focusManager.subscribe(changed),
    () => focusManager.isFocused(),
  );

type Handlers = {
  onBatch: (batch: (UsageRecord | string)[]) => void;
  onError: (error: unknown) => void;
};

/**
 * The reads of the usage queue: up to 500 records every 3 s while `isOpen`. The server removes what
 * it hands out, so a read that was sent is never cancelled: its records go to `onBatch` whatever
 * happened meanwhile. A failure is not retried. A read that waits for the
 * network outlives `enabled`, so it asks what `follow` was last told just before it goes out.
 */
export function queueDrain() {
  let canRead = false;
  return {
    /** Tells the reads whether they may go out; the returned function stops them. */
    follow: (isOpen: boolean) => {
      canRead = isOpen;
      return () => void (canRead = false);
    },
    query: (isOpen: boolean, { onBatch, onError }: Handlers) => ({
      queryKey: logKeys.queue,
      queryFn: async () => {
        if (!canRead) return 0;
        try {
          const batch = await drainUsageQueue(500);
          onBatch(batch);
          return batch.length;
        } catch (error) {
          onError(error);
          throw error;
        }
      },
      enabled: isOpen,
      refetchInterval: DRAIN_MS,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: false,
      retry: false,
      gcTime: 0,
    }),
  };
}

/** Takes the records off the server's usage queue while `drains` allows. */
export function useUsageDrain({
  isLive,
  isOpenTab,
  ...handlers
}: { isLive: boolean; isOpenTab: boolean } & Handlers) {
  const isVisible = useShown();
  const isOpen = drains({ isLive, isOpenTab, isVisible });
  const [drain] = useState(queueDrain);
  // Declared before the query, whose first read then finds that it may go out.
  useEffect(() => drain.follow(isOpen), [drain, isOpen]);
  useQuery(drain.query(isOpen, handlers));
}

import { useEffect, useState, useSyncExternalStore } from "react";
import { focusManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAvailable } from "../../app/useAvailable.ts";
import { listErrorLogs, readLogs, readRequestLog } from "../../lib/api/logs.ts";
import { drainUsageQueue, type UsageRecord } from "../../lib/api/observability.ts";
import { routes } from "../../lib/api/routes.ts";
import { appendPage, type Tail } from "./lines.ts";
import { drains } from "./live.ts";

export const logKeys = {
  tail: ["logs", "tail"] as const,
  requests: ["logs", "request"] as const,
  request: (id: string) => ["logs", "request", id] as const,
  errors: ["logs", "errors"] as const,
  queue: ["logs", "usage-queue"] as const,
};

const FOLLOW_MS = 3_000;
const PAGE_LINES = 300;

/**
 * The application log tail: each read asks only for lines after the last one this tab holds.
 * While following it is read every 3 s, paused while the tab is hidden and reread when it is
 * shown again; paused, it is not read at all. While its page tab is not shown (`isShown`, the
 * Error logs tab is open, or the server writes no log file) it is not read either, not even once on entry.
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
    enabled: isShown,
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

const DRAIN_MS = 3_000;

/** Whether the browser tab is shown, as TanStack's focus manager tracks it. */
const useShown = () =>
  useSyncExternalStore(
    (changed) => focusManager.subscribe(changed),
    () => focusManager.isFocused(),
  );

/**
 * While `drains` allows, takes up to 500 records off the server's usage queue every 3 s. Reading
 * removes them for every reader, so each answer is handed to `onBatch` exactly once instead of
 * being cached, and a failure is not retried: `onError` ends the live view. Pausing or leaving the
 * page cancels the pending read and drops its answer; another tab only stops the next one.
 */
export function useUsageDrain({
  isLive,
  isOpenTab,
  onBatch,
  onError,
}: {
  isLive: boolean;
  isOpenTab: boolean;
  onBatch: (batch: (UsageRecord | string)[]) => void;
  onError: (error: unknown) => void;
}) {
  const client = useQueryClient();
  const isVisible = useShown();
  const [run] = useState(() => ({ id: 0 }));
  useEffect(() => {
    if (!isLive) return;
    return () => {
      run.id++;
      void client.cancelQueries({ queryKey: logKeys.queue });
    };
  }, [isLive, client, run]);
  useQuery({
    queryKey: logKeys.queue,
    queryFn: async ({ signal }) => {
      const started = run.id;
      try {
        const batch = await drainUsageQueue(500, signal);
        if (started === run.id) onBatch(batch);
        return batch.length;
      } catch (error) {
        if (started === run.id && !signal.aborted) onError(error);
        throw error;
      }
    },
    enabled: drains({ isLive, isOpenTab, isVisible }),
    refetchInterval: DRAIN_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
  });
}

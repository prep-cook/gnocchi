import { useEffect, useMemo, useState } from "react";
import {
  focusManager,
  skipToken,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { addBatch, recent, type LiveRequest } from "./live.ts";
import { logKeys, useUsageDrain } from "./queries.ts";

const CLOCK_MS = 10_000;
const none: LiveRequest[] = [];

/**
 * While `isRunning`, sets the time now and every 10 s while the browser tab is shown, and as soon
 * as it is shown again.
 */
function useClock(isRunning: boolean, setNow: (now: number) => void) {
  useEffect(() => {
    if (!isRunning) return;
    const tick = () => {
      if (focusManager.isFocused()) setNow(Date.now());
    };
    // The time may have stood still for long.
    const first = setTimeout(tick);
    const timer = setInterval(tick, CLOCK_MS);
    const unsubscribe = focusManager.subscribe(tick);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      unsubscribe();
    };
  }, [isRunning, setNow]);
}

/** Drops the held requests that are over an hour old. */
export const dropOld = (client: QueryClient) =>
  client.setQueryData<LiveRequest[]>(logKeys.live, (list) => list && recent(list, Date.now()));

/**
 * The requests this tab took off the queue. The server no longer has them, so they outlive the page,
 * also those of a read that ends after it was left. One over an hour old is dropped with the next
 * batch or when the page is opened again. Sign-out clears the query cache, and them.
 */
function useHeld() {
  const client = useQueryClient();
  const { data = none } = useQuery<LiveRequest[]>({
    queryKey: logKeys.live,
    queryFn: skipToken,
    gcTime: Infinity,
  });
  useEffect(() => void dropOld(client), [client]);
  const add = (batch: Parameters<typeof addBatch>[1]) =>
    client.setQueryData<LiveRequest[]>(logKeys.live, (list = none) =>
      addBatch(list, batch, Date.now()),
    );
  return [data, add] as const;
}

/**
 * The opt-in live view: the requests this tab took off the queue in the last hour, newest first,
 * whether it was started since the page opened, and why it last stopped.
 */
export function useLiveRequests({
  isOpenTab,
  isPaused,
  isOff,
}: {
  isOpenTab: boolean;
  isPaused: boolean;
  isOff: boolean;
}) {
  const [isStarted, setStarted] = useState(false);
  const [held, add] = useHeld();
  const [failure, setFailure] = useState<unknown>(null);
  const [now, setNow] = useState(() => Date.now());
  const requests = useMemo(() => recent(held, now).reverse(), [held, now]);
  useClock(isOpenTab && requests.length > 0, setNow);
  useUsageDrain({
    isLive: isStarted && !isPaused && !isOff,
    isOpenTab,
    onBatch: add,
    onError: (error) => {
      setStarted(false);
      setFailure(error);
    },
  });
  const start = () => {
    setFailure(null);
    setStarted(true);
  };
  return {
    requests,
    isStarted: isStarted && !isOff,
    /** Held rows stand where the button that starts the reading would be. */
    canResume: !isStarted && !isOff && failure === null && requests.length > 0,
    failure,
    start,
  };
}

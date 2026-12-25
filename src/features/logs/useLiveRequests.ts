import { useEffect, useMemo, useState } from "react";
import { focusManager } from "@tanstack/react-query";
import { addBatch, recent, type LiveRequest } from "./live.ts";
import { useUsageDrain } from "./queries.ts";

const CLOCK_MS = 10_000;

/** The time, advanced every 10 s while the browser tab is shown and as soon as it is shown again. */
function useClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => {
      if (focusManager.isFocused()) setNow(Date.now());
    };
    const timer = setInterval(tick, CLOCK_MS);
    const unsubscribe = focusManager.subscribe(tick);
    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
  return now;
}

/**
 * The opt-in live view: the requests this page took off the queue in the last hour, newest first,
 * whether it was started, and why it last stopped.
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
  const [held, setHeld] = useState<LiveRequest[]>([]);
  const [failure, setFailure] = useState<unknown>(null);
  const now = useClock();
  const requests = useMemo(() => recent(held, now).reverse(), [held, now]);
  useUsageDrain({
    isLive: isStarted && !isPaused && !isOff,
    isOpenTab,
    onBatch: (batch) => setHeld((list) => addBatch(list, batch, Date.now())),
    onError: (error) => {
      setStarted(false);
      setFailure(error);
    },
  });
  const start = () => {
    setFailure(null);
    setStarted(true);
  };
  return { requests, isStarted: isStarted && !isOff, failure, start };
}

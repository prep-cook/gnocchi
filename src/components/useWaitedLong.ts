import { useEffect, useState } from "react";

/** How long a list waits for a read that only sorts its rows, so that normally no row jumps. */
const ROWS_WAIT = 2_000;

/** Whether the page has been open for longer than that. */
export function useWaitedLong() {
  const [isOver, setIsOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsOver(true), ROWS_WAIT);
    return () => clearTimeout(timer);
  }, []);
  return isOver;
}

import { useEffect, useState } from "react";

/**
 * The page's one clock: the rows' times, the details and the 2-minute quota wait read it. It ticks
 * every second while details are open, whose waits count seconds, and every 15 s otherwise, which
 * the rows' minutes need; a tick rebuilds all rows.
 */
export function useNow(isFast: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), isFast ? 1000 : 15_000);
    return () => clearInterval(id);
  }, [isFast]);
  return now;
}

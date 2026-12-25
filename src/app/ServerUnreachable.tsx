import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@astryxdesign/core/Banner";
import { healthz } from "../lib/api/system.ts";
import { t } from "../lib/i18n.ts";
import { useSession } from "./Session.tsx";

/**
 * Says at the top of every page that the server cannot be reached, until it answers again. Most
 * pages do not poll, so /healthz is asked every 30 s, and every 10 s while something is wrong. Only
 * its answer counts: one request that timed out does not mean the server is gone, and a proxy's
 * error page does not mean it is there.
 */
export function ServerUnreachable() {
  const { online } = useSession();
  const client = useQueryClient();
  const { data: answers, refetch } = useQuery({
    queryKey: ["server", "healthz"],
    queryFn: ({ signal }) => healthz(signal),
    refetchInterval: ({ state }) => (online && state.data !== false ? 30_000 : 10_000),
    refetchIntervalInBackground: false,
    staleTime: 0,
    // Otherwise the query waits while the browser itself is offline, and nothing would be shown.
    networkMode: "always",
  });
  // A request that got no answer is a reason to ask at once.
  useEffect(() => {
    if (!online) void refetch();
  }, [online, refetch]);

  const wasDown = useRef(false);
  useEffect(() => {
    if (answers === false) wasDown.current = true;
    if (!answers || !wasDown.current) return;
    wasDown.current = false;
    // What the page shows is from before the outage, or is a read error. A read on its way is left
    // alone: cancelling the live usage read would lose the records it has taken off the queue.
    void client.invalidateQueries(
      { predicate: (q) => q.queryKey[1] !== "healthz" },
      { cancelRefetch: false },
    );
  }, [answers, client]);

  if (answers !== false) return null;
  return (
    <Banner
      status="error"
      container="section"
      role="alert"
      title={t("app.connection.lost")}
      description={t("app.connection.unreachable")}
    />
  );
}

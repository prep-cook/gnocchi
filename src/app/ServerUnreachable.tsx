import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Banner } from "@astryxdesign/core/Banner";
import { healthz } from "../lib/api/system.ts";
import { t } from "../lib/i18n.ts";
import { useSession } from "./Session.tsx";

/**
 * Mounted while the last request got no answer. Most pages do not poll and would never notice the
 * server coming back, so /healthz is asked every 10 s. It also decides whether the banner shows:
 * one request that timed out does not mean the server is gone.
 */
function Probe() {
  const client = useQueryClient();
  const { data: answers } = useQuery({
    queryKey: ["server", "healthz"],
    queryFn: ({ signal }) => healthz(signal),
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    staleTime: 0,
    // The next outage must not start with this one's last answer.
    gcTime: 0,
    // Otherwise the query waits while the browser itself is offline, and nothing would be shown.
    networkMode: "always",
  });
  const wasDown = useRef(false);
  useEffect(() => {
    if (answers === false) wasDown.current = true;
    if (!answers || !wasDown.current) return;
    wasDown.current = false;
    // What the page shows is from before the outage, or is a read error.
    void client.invalidateQueries();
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

/** Says at the top of every page that the server cannot be reached, until it answers again. */
export function ServerUnreachable() {
  return useSession().online ? null : <Probe />;
}

import { queryOptions, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { usageCosts, type DaySpan, type UsageCosts } from "../../lib/api/observability.ts";
import { DEFAULT_RANGE, spanTo, type Group } from "./cost.ts";

/** The view shows whole days, so a minute is soon enough. */
const POLL_MS = 60_000;

const costsQuery = (group: Group | "day", span?: DaySpan) =>
  queryOptions({
    queryKey: ["usage", "costs", group, span?.from, span?.to],
    queryFn: ({ signal }) => usageCosts(group, span, signal),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });

/** The first error among `queries` and a retry of all that failed: they fail for one reason. */
function failureOf(queries: UseQueryResult<UsageCosts>[]) {
  const failed = queries.filter((query) => query.isError);
  if (!failed.length) return undefined;
  return { error: failed[0].error, retry: () => failed.forEach((query) => void query.refetch()) };
}

/**
 * The costs of the last `days` days, per day and per `group`. Days are the server's, whose clock may
 * be in another time zone, so its own span says which day is its last; another span ends there too.
 * The groups are read for the span the daily answer names, so midnight cannot come between the two.
 */
export function useCosts(days: number, group: Group) {
  const latest = useQuery(costsQuery("day"));
  const to = latest.data?.to;
  const chosen = days === DEFAULT_RANGE || !to ? undefined : spanTo(to, days);
  const perDay = useQuery({
    ...costsQuery("day", chosen),
    enabled: days === DEFAULT_RANGE || !!chosen,
  });
  const span = perDay.data && { from: perDay.data.from, to: perDay.data.to };
  const perGroup = useQuery({ ...costsQuery(group, span), enabled: !!span });
  // A failed reread leaves the table standing, so it is reported with the daily reads.
  const isTableMissing = perGroup.isError && !perGroup.data;
  return {
    perDay: perDay.data,
    perGroup: perGroup.data,
    failure: failureOf(isTableMissing ? [latest, perDay] : [latest, perDay, perGroup]),
    groupFailure: isTableMissing ? failureOf([perGroup]) : undefined,
  };
}

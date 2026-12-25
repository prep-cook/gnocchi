import { useEffect, useReducer } from "react";
import { available, onCapabilityChange } from "../lib/api/client.ts";

/** `available(route)`, read again whenever the server answers a route as not implemented. */
export function useAvailable() {
  const [, changed] = useReducer((n: number) => n + 1, 0);
  useEffect(() => onCapabilityChange(changed), []);
  return available;
}

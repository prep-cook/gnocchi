import { useHashParams } from "./useHashRoute.ts";

/** Opens the settings dialog over the page shown, at `section` when one is named. */
export function useOpenSettings(): (section?: string) => void {
  const [, setParams] = useHashParams();
  return (section) => setParams({ open: "settings", section }, "push");
}

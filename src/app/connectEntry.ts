import { useHashParams } from "./useHashRoute.ts";

/**
 * The one way to start connecting an account: it opens the wizard over the page shown, through the
 * hash so the unsaved-changes guard still asks. With a provider the wizard starts at that
 * provider's own step.
 */
export function useConnectAccount(): (provider?: string) => void {
  const [, setParams] = useHashParams();
  return (provider) => setParams({ open: "connect", connect: provider }, "push");
}

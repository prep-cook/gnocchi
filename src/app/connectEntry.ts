import { useHashParams } from "./useHashRoute.ts";

/** The provider the last press asked for, until the wizard has opened for it. */
let pressed: string | undefined;

/** Whether a press opens the wizard for `provider`; a reload or Back brings its address alone. */
export const isPressed = (provider: string | null) => !!provider && provider === pressed;
export const forgetPress = () => void (pressed = undefined);

/**
 * The one way to start connecting an account: it opens the wizard over the page shown, through the
 * hash so the unsaved-changes guard still asks. With a provider the wizard starts at that
 * provider's own step.
 */
export function useConnectAccount(): (provider?: string) => void {
  const [, setParams] = useHashParams();
  return (provider) => {
    pressed = provider;
    setParams({ open: "connect", connect: provider }, "push");
  };
}

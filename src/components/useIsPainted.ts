import { useDeferredValue } from "react";

/**
 * False in a component's first render, then true in a second one that lets the browser paint the
 * first, and that a press or an answer interrupts.
 */
export const useIsPainted = () => useDeferredValue(true, false);

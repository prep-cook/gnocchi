import { useMediaQuery } from "@astryxdesign/core/hooks";
import { layout } from "../themes/site/layout.ts";

/** Whether the window has room for the details beside a list; without it they open as a sheet. */
export const useHasPanelRoom = () => useMediaQuery(layout.panelRoom);

import { createContext, use } from "react";
import { t } from "../lib/i18n.ts";

/** Whether the header has no room for its title and the primary action's full label on one line. */
export const ShortLabelContext = createContext(false);

/** What an Add button shows in place of its label there; the label stays its accessible name. */
export const useShortLabel = () => (use(ShortLabelContext) ? { children: t("app.list.add") } : {});

import { useState } from "react";
import { useClientKeyWrite } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { saveClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { switched } from "./limits.ts";

/** The table's on and off switches, one write at a time. */
export function useKeySwitch() {
  const action = useAction("keys");
  const write = useClientKeyWrite(action);
  const [toggling, setToggling] = useState<string | null>(null);
  return {
    busy: action.busy,
    /** The id of the key whose switch is being written. */
    toggling: action.busy ? toggling : null,
    toggle: async (resource: ClientKey, on: boolean) => {
      if (action.busy) return;
      setToggling(resource.id);
      await write(
        () => saveClientKey(resource, switched(resource.spec, on), resource.description ?? ""),
        on ? t("keys.toggle.on") : t("keys.toggle.off"),
      );
    },
  };
}

export type KeySwitch = ReturnType<typeof useKeySwitch>;

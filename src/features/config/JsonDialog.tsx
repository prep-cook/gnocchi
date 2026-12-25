import { useHashParams } from "../../app/useHashRoute.ts";
import type { Action } from "../../app/useAction.ts";
import { ConfigEditor } from "../../components/ConfigEditor.tsx";
import { jsonSections } from "../../i18n/config.ts";
import { t } from "../../lib/i18n.ts";
import { jsonPaths } from "./entries.tsx";

/** The JSON editor of the section `?key=` names. */
export function JsonDialog({ action }: { action: Action }) {
  const [{ key }, setParams] = useHashParams();
  const section = jsonSections.find((s) => jsonPaths[s] === key);
  return (
    <ConfigEditor
      source={section && key ? { path: key } : null}
      title={section ? t(`config.json.${section}`) : ""}
      hashKey="key"
      action={action}
      onClose={() => setParams({ key: undefined }, "push")}
    />
  );
}

// The rows under the passkey address in the Access settings: whether passkeys work here, the button
// that adds one, and the ones there are. The list and Delete need the session alone, so they show
// at any address; only adding depends on this one.
import { Button } from "@astryxdesign/core/Button";
import type { SettingsEntry } from "../../app/settings/SettingsRows.tsx";
import { icons } from "../../components/icons.ts";
import { Bone } from "../../components/LineSkeleton.tsx";
import type { Passkey } from "../../lib/api/passkeys.ts";
import type { Config } from "../../lib/api/config.ts";
import { storedValue } from "../../lib/configPath.ts";
import { t } from "../../lib/i18n.ts";
import { hasPasskeys } from "../../lib/passkey.ts";
import { isPasskeyOrigin } from "../../lib/passkeyOrigin.ts";
import { MAX_PASSKEYS } from "../../lib/passkeyWrites.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { ago } from "../../lib/time.ts";
import { layout } from "../../themes/site/layout.ts";
import { AddPasskey } from "./AddPasskey.tsx";
import { DeletePasskey } from "./DeletePasskey.tsx";
import { usePasskeys, useWorksHere } from "./queries.ts";

const ORIGIN = "management/passkey-origin";

/** What this needs of the settings dialog's draft. */
type Draft = {
  config: { data: Config | undefined };
  values: Readonly<Record<string, unknown>>;
  pending: readonly unknown[];
  set: (path: string, value: unknown) => void;
};

/** The one row that is always there, so nothing below it moves while its state is read. */
const stateRow = (hint: string, control: SettingsEntry["control"]): SettingsEntry => ({
  id: "passkeys",
  title: t("passkeys.row.title"),
  hint,
  icon: icons.passkey,
  isLive: true,
  control,
});

/** Why passkeys do not work here, and a way there when this address could be the one. */
function offRow(stored: string, { values, set }: Draft) {
  if (stored === location.origin) return stateRow(t("passkeys.off.proxy"), null);
  const isEmpty = (values[ORIGIN] ?? stored) === "";
  return stateRow(
    t("passkeys.off.address", { origin: location.origin }),
    isEmpty && isPasskeyOrigin(location.origin) ? (
      <Button
        label={t("passkeys.off.fill")}
        variant="secondary"
        onClick={() => {
          set(ORIGIN, location.origin);
          // This button goes with the empty field, so the focus moves to what it filled in.
          document.querySelector<HTMLElement>(`[data-setting="${ORIGIN}"] input`)?.focus();
        }}
      />
    ) : null,
  );
}

function passkeyRow(passkey: Passkey, hasUnsaved: boolean): SettingsEntry {
  const added = t("passkeys.row.added", { when: ago(passkey.created_at) });
  const elsewhere = t("passkeys.row.elsewhere", { host: passkey.rp_id });
  return {
    id: passkey.id,
    title: passkey.label,
    hint: passkey.rp_id === location.hostname ? added : `${added} · ${elsewhere}`,
    icon: icons.passkey,
    control: <DeletePasskey passkey={passkey} hasUnsaved={hasUnsaved} />,
  };
}

type Reads = {
  here: ReturnType<typeof useWorksHere>;
  list: ReturnType<typeof usePasskeys>;
};

/** What the row above the list says: a failed read, why adding does not work here, or Add. */
function stateEntry({ here, list }: Reads, stored: string | undefined, draft: Draft) {
  const failed = [here, list].find((read) => read.isLoadingError);
  if (failed)
    return stateRow(
      `${t("app.read.failed", { what: t("passkeys.list.what") })}: ${errorText(failed.error)}`,
      <Button
        label={t("app.read.retry")}
        variant="secondary"
        onClick={() => void failed.refetch()}
      />,
    );
  if (stored !== undefined && here.data === false) return offRow(stored, draft);
  if (here.data && !hasPasskeys()) return stateRow(t("passkeys.off.browser"), null);
  if (!here.data || !list.data) {
    const bone = <Bone width={layout.valueSkeleton.width} height={layout.headerControl} />;
    return stateRow(t("passkeys.row.purpose"), bone);
  }
  const isFull = list.data.length >= MAX_PASSKEYS;
  const hint = isFull ? t("passkeys.row.full", { max: MAX_PASSKEYS }) : t("passkeys.row.purpose");
  return stateRow(hint, <AddPasskey isFull={isFull} />);
}

export function usePasskeyEntries(draft: Draft, isShown: boolean): SettingsEntry[] {
  const { data } = draft.config;
  const value = data && storedValue(data, ORIGIN);
  const stored = data && (typeof value === "string" ? value : "");
  const here = useWorksHere(stored, isShown);
  const list = usePasskeys(isShown);
  const hasUnsaved = draft.pending.length > 0;
  return [
    stateEntry({ here, list }, stored, draft),
    ...(list.data ?? []).map((passkey) => passkeyRow(passkey, hasUnsaved)),
  ];
}

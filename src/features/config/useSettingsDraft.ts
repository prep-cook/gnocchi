import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  keptDraft,
  serverKeys,
  useConfig,
  useConfigChanges,
  useModelPrices,
  type AwaitedList,
} from "../../app/serverQueries.ts";
import { ShownError, useAction } from "../../app/useAction.ts";
import { useUnsavedChanges } from "../../app/useHashRoute.ts";
import { ApiError } from "../../lib/api/client.ts";
import { ConfigChangedError, type Config } from "../../lib/api/config.ts";
import { absent } from "../../lib/configPath.ts";
import { refusedKeys } from "../../lib/configRefusal.ts";
import { t } from "../../lib/i18n.ts";
import { errorText } from "../../lib/serverErrors.ts";
import {
  changes,
  draftAfterFailure,
  editDraft,
  refusedSetting,
  type Change,
  type Draft,
  type Setting,
} from "./settings.ts";

/** How long the update that a new source of the price list starts is waited for. */
const LIST_WAIT = 30_000;

/** Why the server refused the changes, and which setting it refused where that is known. */
export type Refusal = { message: string; setting: Setting | undefined };

/** The write's own answer that a value is not accepted; a failed read before it refused none. */
const isRefusal = (error: unknown): error is ApiError =>
  error instanceof ApiError &&
  error.method !== "GET" &&
  (error.status === 400 || error.status === 422);

/**
 * The changed settings of every group, kept until they are saved or dropped; leaving with some
 * asks first. `round` is bumped when the draft is dropped, so the fields' typed text starts again
 * from the server's. The price list is read only while `showsPrices`, and again each time that
 * begins.
 */
export function useSettingsDraft(showsPrices: boolean) {
  const config = useConfig();
  const [{ values, baseline }, setDraft] = useState<{ values: Draft; baseline: Draft }>({
    values: {},
    baseline: {},
  });
  const [round, setRound] = useState(0);
  const [refusal, setRefusal] = useState<Refusal>();
  const [awaited, setAwaited] = useState<AwaitedList>();
  const prices = useModelPrices({ enabled: showsPrices, awaited, isReread: true });
  const queryClient = useQueryClient();
  const action = useAction("config");
  const apply = useConfigChanges(action);
  const pending = config.data ? changes(config.data, values, baseline) : [];
  useUnsavedChanges(pending.length > 0, "open");
  const reset = () => {
    setDraft({ values: {}, baseline: {} });
    setRound((n) => n + 1);
    setRefusal(undefined);
  };
  /** All of `list` or nothing, each against the stored value it was changed from; whether it is in. */
  const save = async (list: readonly Change[]) => {
    let isRefused = false;
    setRefusal(undefined);
    const was = prices.data?.list;
    const ok = await apply(
      () =>
        list.map(({ setting, before, after }) => ({
          path: setting.path,
          before,
          next: after,
          unset: absent,
        })),
      t("config.review.saved"),
      (error) => {
        isRefused = error instanceof ConfigChangedError;
        if (!isRefusal(error)) return keptDraft(error);
        const setting = refusedSetting(refusedKeys(error), list);
        setRefusal({ message: errorText(error), setting });
        return new ShownError(error.message, { cause: error });
      },
      true,
    );
    if (ok) {
      if (list.some(({ setting }) => setting.path === "models/prices"))
        setAwaited({ was, until: Date.now() + LIST_WAIT });
      reset();
      return true;
    }
    // The config was read again before the write settled, so this compares against that copy.
    const latest = queryClient.getQueryData<Config>(serverKeys.config);
    if (latest) setDraft((d) => draftAfterFailure(isRefused, latest, d));
    return false;
  };
  return {
    config,
    prices,
    action,
    values,
    pending,
    round,
    refusal,
    reset,
    save,
    set: (path: string, value: unknown) => {
      setRefusal(undefined);
      setDraft((d) =>
        config.data ? editDraft(config.data, d.values, path, value, d.baseline) : d,
      );
    },
  };
}

export type SettingsDraft = ReturnType<typeof useSettingsDraft>;

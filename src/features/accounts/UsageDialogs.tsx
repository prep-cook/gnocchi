// What an account's own actions ask before anything goes to the provider: which usage reset to use,
// and whether a Codex account's credits may be used after the limit.
import { useEffect, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { VStack } from "@astryxdesign/core/Layout";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { useQuota } from "../../app/QuotaProvider.tsx";
import { FormDialog } from "../../components/FormDialog.tsx";
import type { Row } from "../../lib/accountRows.ts";
import { afterUse, type UsageReset } from "../../lib/accountUsage.ts";
import { ApiError, ConnectionError, sessionMark } from "../../lib/api/client.ts";
import { resetCooldown } from "../../lib/api/routing.ts";
import { allowCredits } from "../../lib/codexCredits.ts";
import { usageOf } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { isUnclear, ProviderRefusal } from "../../lib/providerRequest.ts";
import { quotaErrorText } from "../../lib/quota.ts";
import { errorText } from "../../lib/serverErrors.ts";
import { spendReset, unfinishedReset } from "../../lib/usageResets.ts";
import { roles } from "../../themes/site/roles.ts";
import { useResets } from "./queries.ts";
import type { Writes } from "./writes.tsx";

export type UsageAsk = { kind: "reset" | "credits"; row: Row };
type Props = { row: Row; writes: Writes; onClose: () => void };

const isOwn = (error: unknown) => error instanceof ApiError || error instanceof ConnectionError;

function providerErrorText(error: unknown) {
  if (isOwn(error)) return errorText(error);
  if (!(error instanceof ProviderRefusal)) return t("accounts.credits.badAnswer");
  const { status } = error;
  if (status === 404) return t("accounts.credits.notOffered");
  const isRefused = status === 401 || status === 403;
  return quotaErrorText({ reason: isRefused ? "tokenRefused" : "status", status });
}

/** The page's action words this server's errors, and says nothing of a session that ended. */
const worded = (error: unknown) => (isOwn(error) ? error : new Error(providerErrorText(error)));

/** Why no reset was used. */
const unusedText = {
  nothing: () => t("accounts.resets.nothing"),
  gone: () => t("accounts.resets.noCredit"),
  tooSoon: () => t("accounts.resets.tooSoon"),
  refused: () => t("accounts.resets.refused"),
};

const usable = (list: UsageReset[]) => list.filter(({ waits }) => !waits);

function useReset({ row, writes, onClose }: Props) {
  const quota = useQuota();
  const { note } = quota;
  const { account, name } = row;
  const usage = usageOf(quota.limits(account));
  // What may have been used already is what another try is for, whatever the provider lists by now.
  const [unfinished, setUnfinished] = useState(() => unfinishedReset(account));
  const read = useResets(account, !unfinished);
  const [chosen, setChosen] = useState("");
  const { data } = read;
  const list = usable(data ?? []);
  const isEmpty = !!data && !list.length;
  // The action goes off then: with none left, or for what those that are left wait for.
  useEffect(() => {
    if (isEmpty) note(account, { list: data, ...(!data.length && { resets: 0 }) });
  }, [isEmpty, note, account, data]);
  const reset = list.find(({ id }) => id === chosen) ?? list.at(0);
  const wanted = unfinished?.id ?? reset?.id;

  /** The reset stands whatever comes of these: a failure here is told as its own. */
  const settle = async (isSameSession: () => boolean) => {
    notify("success", t("accounts.resets.done"));
    try {
      await resetCooldown(account.id);
    } catch (error) {
      if (!isSameSession()) return;
      const why = { name, error: errorText(error) };
      notify("warning", t("accounts.resets.cooldownStays", why));
    }
    void quota.recheck(account);
    await writes.reload();
  };
  const send = async (used: string) => {
    const isSameSession = sessionMark();
    let outcome;
    try {
      outcome = await spendReset(account, used, usage?.organization);
    } catch (error) {
      if (!isUnclear(error) || !isSameSession()) throw worded(error);
      return setUnfinished(unfinishedReset(account));
    }
    onClose();
    // Used now or before; the check that follows can fail.
    if (outcome === "done" || outcome === "gone") {
      const known = data ?? usageOf(quota.limits(account))?.list;
      if (known) note(account, afterUse(known, used));
    }
    if (outcome !== "done") throw new Error(unusedText[outcome]());
    await settle(isSameSession);
  };
  const press = () => {
    if (wanted) void writes.run("resetUsage", new Set([row.key]), () => send(wanted));
    else if (!read.isFetching) void read.refetch();
  };
  return { read, list, isEmpty, reset, unfinished, setChosen, press };
}

type Reset = ReturnType<typeof useReset>;

const expiryText = ({ expires }: UsageReset) =>
  expires < Infinity
    ? t("accounts.resets.expires", { at: expires })
    : t("accounts.resets.noExpiry");

function resetWords({ read, reset, unfinished }: Reset, hasChoice: boolean) {
  if (unfinished)
    return t("accounts.resets.unclear", { error: providerErrorText(unfinished.error) });
  if (read.isFetching) return t("accounts.resets.reading");
  if (read.error) return t("accounts.resets.readFailed", { error: providerErrorText(read.error) });
  if (!reset) return t("accounts.resets.empty");
  if (hasChoice || reset.expires === Infinity) return t("accounts.resets.askDetail");
  return t("accounts.resets.askDetailExpiring", { at: reset.expires });
}

function ResetDialog(props: Props) {
  const { row, writes, onClose } = props;
  const usage = usageOf(useQuota().limits(row.account));
  const state = useReset(props);
  const { read, list, isEmpty, reset, unfinished, setChosen, press } = state;
  // Until the list has come the last check stands in, so that the dialog rarely changes.
  const known = read.data ?? usage?.list;
  const hasChoice = (known ? usable(known).length : (usage?.resets ?? 0)) > 1;
  const title = t("accounts.resets.askTitle", { name: row.name });
  const words = resetWords(state, hasChoice);
  const isAsking = !unfinished && (read.isFetching || !!reset);
  const action = isAsking ? t("accounts.actions.resetUsage") : t("app.read.retry");
  if (isEmpty)
    return (
      <FormDialog
        title={title}
        submitLabel={t("app.dialog.close")}
        busy={false}
        hasCancel={false}
        onSubmit={onClose}
        onClose={onClose}
      >
        <Text>{words}</Text>
      </FormDialog>
    );
  if (!hasChoice)
    return (
      <AlertDialog
        isOpen
        onOpenChange={(open) => !open && !writes.busy && onClose()}
        title={title}
        description={words}
        actionLabel={action}
        cancelLabel={t("app.dialog.cancel")}
        isActionLoading={writes.busy || read.isFetching}
        onAction={press}
      />
    );
  return (
    <FormDialog
      title={title}
      submitLabel={action}
      busy={writes.busy}
      isSubmitWaiting={read.isFetching}
      isDestructive
      hasCancelFocus
      onSubmit={press}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <Text>{words}</Text>
        {!unfinished && reset && (
          <Selector
            label={t("accounts.resets.which")}
            width="100%"
            options={list.map((each) => ({ value: each.id, label: expiryText(each) }))}
            value={reset.id}
            onChange={setChosen}
          />
        )}
      </VStack>
    </FormDialog>
  );
}

function CreditDialog({ row, writes, onClose }: Props) {
  const quota = useQuota();
  const { account, name } = row;
  const [pressed, setPressed] = useState<boolean>();
  const set = (value: boolean) => {
    if (writes.busy) return;
    setPressed(value);
    void writes.run("creditSetting", new Set([row.key]), async () => {
      const now = await allowCredits(account, value).catch((error: unknown) => {
        throw worded(error);
      });
      quota.note(account, { allowed: { value: now, at: Date.now() } });
      onClose();
      notify("success", now ? t("accounts.credits.allowed") : t("accounts.credits.denied"));
    });
  };
  return (
    <FormDialog
      title={t("accounts.actions.creditSetting")}
      submitLabel={t("accounts.credits.allow")}
      busy={writes.busy}
      second={{
        label: t("accounts.credits.deny"),
        isBusy: writes.busy && pressed === false,
        onPress: () => set(false),
      }}
      onSubmit={() => set(true)}
      onClose={onClose}
    >
      <Text>{t("accounts.credits.settingDetail", { name })}</Text>
    </FormDialog>
  );
}

export function UsageDialog({ ask, ...props }: Omit<Props, "row"> & { ask: UsageAsk }) {
  const Asked = ask.kind === "reset" ? ResetDialog : CreditDialog;
  return <Asked row={ask.row} {...props} />;
}

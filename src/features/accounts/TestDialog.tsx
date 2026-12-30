// Tests one account with one real request. Closing the dialog ends the request.
import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { useQuota } from "../../app/QuotaProvider.tsx";
import { useAbort } from "../../app/useAbort.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { ModelField } from "../../components/ModelsField.tsx";
import { StateText } from "../../components/Titled.tsx";
import { UpstreamReply } from "../../components/UpstreamReply.tsx";
import type { Row } from "../../lib/accountRows.ts";
import { testCredential } from "../../lib/api/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { refusalOf, resultOf, type Outcome } from "./accountTest.ts";
import { accountModelsQuery, useAccountModels } from "./queries.ts";
import type { Writes } from "./writes.tsx";

type Props = { row: Row; writes: Writes; onClose: () => void };

function useTest({ row, writes }: Props) {
  const { start } = useAbort();
  const quota = useQuota();
  const [isRunning, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>();
  const run = async (model: string) => {
    const signal = start();
    setRunning(true);
    setOutcome(undefined);
    const next = await testCredential(row.id, model, signal).then(resultOf, (error: unknown) =>
      refusalOf(error, model),
    );
    if (signal.aborted) return;
    setRunning(false);
    setOutcome(next);
    if (next.state === "ready") quota.verified(row.account);
    // It counts as a request of the account, so it can start or end a cooldown. Only the end of the
    // session fails this, which the page tells itself.
    void writes.reload().catch(() => undefined);
  };
  return { isRunning, outcome, run };
}

/** Always there, so that a screen reader hears a result arrive in it. */
const Result = ({ outcome }: { outcome: Outcome | undefined }) => (
  <VStack role="status">
    {outcome && (
      <VStack gap={roles.gap.heading} paddingBlockStart={roles.gap.card}>
        <StateText state={outcome.state}>{outcome.line}</StateText>
        {outcome.note && <Text>{outcome.note}</Text>}
        {outcome.reply && <UpstreamReply message={outcome.reply} />}
      </VStack>
    )}
  </VStack>
);

type Models = NonNullable<ReturnType<typeof useAccountModels>["data"]>;
const testable = (models: Models) => models.filter((m) => m.testable).map(({ id }) => id);

/** The models to offer; the field waits for them when a name is typed before they are read. */
function useOffered(row: Row) {
  const { id, key } = row;
  const client = useQueryClient();
  const { data, isError } = useAccountModels(row);
  const read = useCallback(
    () => client.ensureQueryData(accountModelsQuery(id, key)).then(testable, () => []),
    [client, id, key],
  );
  return {
    served: isError ? [] : read,
    isError,
    hasNone: data !== undefined && testable(data).length === 0,
  };
}

export function TestDialog(props: Props) {
  const { row, onClose } = props;
  const [model, setModel] = useState("");
  const { served, isError, hasNone } = useOffered(row);
  const { isRunning, outcome, run } = useTest(props);
  const hint = isError
    ? t("accounts.test.modelsUnread")
    : hasNone
      ? t("accounts.test.noModel")
      : undefined;
  return (
    <FormDialog
      title={t("accounts.test.title", { name: row.name })}
      submitLabel={t("providers.keyTest.test")}
      cancelLabel={t("app.dialog.close")}
      busy={false}
      isSubmitWaiting={isRunning}
      isSubmitDisabled={hasNone}
      onSubmit={() => void run(model)}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <Text>{t("accounts.test.detail")}</Text>
        <ModelField
          label={t("models.col.model")}
          placeholder={t("accounts.test.auto")}
          description={hint}
          served={served}
          model={model}
          onChange={setModel}
        />
      </VStack>
      <Result outcome={outcome} />
    </FormDialog>
  );
}

// An account's own settings, saved together on the document the form was filled from.
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useUnsavedChanges } from "../../app/useHashRoute.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import { updateCredential } from "../../lib/api/credentials.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import type { AccountProps } from "./AccountMenu.tsx";
import { isStale } from "./batch.ts";
import { draftOf, draftPatch, redraft, type FieldValues } from "./rows.ts";

type Props = Pick<AccountProps, "row" | "writes">;

function useDraft({ row, writes }: Props) {
  const [draft, setDraft] = useState(() => draftOf(row.account));
  const [seen, setSeen] = useState(row.account.document_hash);
  const { values } = draft;
  const edits = draftPatch(draft);
  const isDirty = Object.keys(edits).length > 0;
  useUnsavedChanges(isDirty);
  // An untouched form follows the list; an edited one keeps the document it was filled from.
  if (seen !== row.account.document_hash) {
    setSeen(row.account.document_hash);
    if (!isDirty) setDraft(draftOf(row.account));
  }
  const set = (changes: Partial<FieldValues>) =>
    setDraft((d) => ({ ...d, values: { ...d.values, ...changes } }));
  const save = () =>
    writes.run(
      "fields",
      new Set([row.key]),
      async () => {
        try {
          const account = await updateCredential(draft.account, edits);
          // What was typed since the request went out stays an edit.
          setDraft((d) => redraft(d, account, values));
        } catch (e) {
          if (isStale(e) && (await writes.reload()))
            setDraft((d) => redraft(d, writes.current(row.id) ?? d.account));
          throw e;
        }
        if (await writes.reload()) writes.repick([row.account]);
      },
      t("accounts.done.saved"),
    );
  return { values, set, save, isDirty };
}

export function AccountFields({ row, writes }: Props) {
  const isAvailable = useAvailable();
  const { values, set, save, isDirty } = useDraft({ row, writes });
  const number = (k: "priority" | "weight" | "request_retry", label: string, hint: string) => (
    <NumberInput
      label={label}
      placeholder={hint}
      value={values[k]}
      isIntegerOnly
      hasClear
      onChange={(v: number | null) => set({ [k]: v })}
    />
  );
  return (
    <VStack gap={3}>
      <TextInput
        label={t("accounts.fields.note")}
        value={values.note}
        onChange={(note) => set({ note })}
      />
      {number("priority", t("accounts.fields.priority"), t("accounts.fields.priorityHint"))}
      {number("weight", t("accounts.fields.weight"), t("accounts.fields.weightHint"))}
      {number("request_retry", t("accounts.fields.retries"), t("accounts.fields.retriesHint"))}
      <HStack>
        <Button
          label={t("accounts.fields.save")}
          isLoading={writes.isBusy("fields", new Set([row.key]))}
          isDisabled={!isDirty || !isAvailable(routes.updateCredential)}
          onClick={() => void save()}
        />
      </HStack>
    </VStack>
  );
}

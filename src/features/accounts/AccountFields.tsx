// An account's own settings, saved together on the document the form was filled from.
import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useUnsavedChanges } from "../../app/useHashRoute.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import type { Row } from "../../lib/accountRows.ts";
import { updateCredential } from "../../lib/api/credentials.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import type { AccountProps } from "./AccountMenu.tsx";
import { isStale } from "./batch.ts";
import { draftOf, draftPatch, redraft, type Draft, type FieldValues } from "./rows.ts";

const isEdited = (draft: Draft) => Object.keys(draftPatch(draft)).length > 0;

/** `opened` tells one opening of an account from the next; `seen` is the document last listed. */
type Held = { id: string; opened: symbol; seen: string | undefined; draft: Draft };
const hold = ({ id, account }: Row): Held => ({
  ...{ id, opened: Symbol("opened"), seen: account.document_hash },
  draft: draftOf(account),
});

/**
 * The form of the open account. The page keeps it, since the side panel and the phone's sheet each
 * mount fields of their own, and what is typed outlives the change from one to the other.
 */
export function useHeldDraft(row: Row | undefined) {
  const [held, setHeld] = useState(() => row && hold(row));
  if (held?.id !== row?.id) setHeld(row && hold(row));
  else if (held && row && held.seen !== row.account.document_hash)
    // An untouched form follows the list; an edited one keeps the document it was filled from.
    setHeld({
      ...held,
      seen: row.account.document_hash,
      draft: isEdited(held.draft) ? held.draft : draftOf(row.account),
    });
  // `open` holds the form open: closing the details, or a dialog over them, drops it.
  useUnsavedChanges(!!held && isEdited(held.draft), "open");
  if (!held) return undefined;
  return {
    draft: held.draft,
    /** An answer that comes after the account was closed changes no later opening. */
    setDraft: (next: (draft: Draft) => Draft) =>
      setHeld((h) => (h?.opened === held.opened ? { ...h, draft: next(h.draft) } : h)),
  };
}

export type HeldDraft = NonNullable<ReturnType<typeof useHeldDraft>>;

type Props = Pick<AccountProps, "row" | "writes"> & { held: HeldDraft };

function useFields({ row, writes, held }: Props) {
  const { draft, setDraft } = held;
  const { values } = draft;
  const edits = draftPatch(draft);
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
  return { values, set, save, isDirty: isEdited(draft) };
}

export function AccountFields(props: Props) {
  const { row, writes } = props;
  const isAvailable = useAvailable();
  const { values, set, save, isDirty } = useFields(props);
  const number = (
    k: "priority" | "weight" | "request_retry",
    label: string,
    hint: string,
    units?: string,
  ) => (
    <NumberInput
      label={label}
      placeholder={hint}
      units={units}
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
      {number(
        "weight",
        t("accounts.fields.weight"),
        t("accounts.fields.weightHint"),
        t("accounts.fields.weightUnit"),
      )}
      {number(
        "request_retry",
        t("accounts.fields.retries"),
        t("accounts.fields.retriesHint"),
        t("config.unit.rounds"),
      )}
      <HStack>
        <Button
          label={t("accounts.fields.save")}
          isLoading={writes.isBusy("fields", new Set([row.key]))}
          isDisabled={writes.busy || !isDirty || !isAvailable(routes.updateCredential)}
          onClick={() => void save()}
        />
      </HStack>
    </VStack>
  );
}

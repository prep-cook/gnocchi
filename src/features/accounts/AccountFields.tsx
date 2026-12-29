// An account's own settings, saved together on the document the form was filled from.
import { useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { ShownError } from "../../app/useAction.ts";
import { useUnsavedChanges } from "../../app/useHashRoute.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import type { Row } from "../../lib/accountRows.ts";
import { ApiError } from "../../lib/api/client.ts";
import { updateCredential } from "../../lib/api/credentials.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import { errorText } from "../../lib/serverErrors.ts";
import type { AccountProps } from "./AccountMenu.tsx";
import { isStale } from "./batch.ts";
import { MoreFields } from "./MoreFields.tsx";
import { ownQuery } from "./queries.ts";
import {
  draftOf,
  draftPatch,
  hasMore,
  invalidField,
  isEdited,
  ownOf,
  redraft,
  refusalAt,
  type Draft,
  type FieldValues,
  type Own,
} from "./rows.ts";

/** `opened` tells one opening of an account from the next; `seen` is the document last listed. */
type Held = { id: string; opened: symbol; seen: string | undefined; draft: Draft };
const hold = ({ id, account }: Row): Held => ({
  ...{ id, opened: Symbol("opened"), seen: account.document_hash },
  draft: draftOf(account),
});

/** The form as `row` and what was read of its settings leave it; `held` itself when they agree. */
function follow(held: Held | undefined, row: Row | undefined, own: Own | undefined) {
  if (held?.id !== row?.id) return row && hold(row);
  if (!held || !row) return held;
  const hash = row.account.document_hash;
  if (held.seen !== hash) {
    // An untouched form follows the list; an edited one keeps the document it was filled from.
    const draft = isEdited(held.draft) ? held.draft : draftOf(row.account, held.draft.own);
    return { ...held, seen: hash, draft };
  }
  if (!own || held.draft.own === own) return held;
  return { ...held, draft: redraft(held.draft, held.draft.account, undefined, own) };
}

/**
 * The form of the open account. The page keeps it, since the side panel and the phone's sheet each
 * mount fields of their own, and what is typed outlives the change from one to the other.
 */
export function useHeldDraft(row: Row | undefined) {
  const [held, setHeld] = useState(() => row && hold(row));
  const account = held?.draft.account;
  const read = useQuery({
    ...ownQuery(account?.id ?? "", account?.document_hash),
    enabled: !!account && !account.runtime_only,
  });
  const next = follow(held, row, read.data);
  if (next !== held) setHeld(next);
  // `open` holds the form open: closing the details, or a dialog over them, drops it.
  useUnsavedChanges(!!held && isEdited(held.draft), "open");
  const latest = useRef<Held | undefined>(undefined);
  useLayoutEffect(() => {
    latest.current = held;
    return () => {
      latest.current = undefined;
    };
  }, [held]);
  if (!held) return undefined;
  return {
    draft: held.draft,
    /** What the form holds by the time a write is answered; undefined once the account was closed. */
    valuesNow: () =>
      latest.current?.opened === held.opened ? latest.current.draft.values : undefined,
    read: { error: read.error, retry: () => void read.refetch() },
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
  const queryClient = useQueryClient();
  const set = (changes: Partial<FieldValues>) =>
    setDraft((d) => ({ ...d, error: undefined, values: { ...d.values, ...changes } }));
  const send = async () => {
    try {
      const account = await updateCredential(draft.account, draftPatch(draft));
      const own = ownOf(account);
      queryClient.setQueryData(ownQuery(account.id, account.document_hash).queryKey, own);
      // What was typed since the request went out stays an edit.
      setDraft((d) => redraft(d, account, values, own));
    } catch (e) {
      const now = held.valuesNow();
      const error =
        now && e instanceof ApiError ? refusalAt(e.pointer, errorText(e), values, now) : undefined;
      if (error) {
        setDraft((d) => ({ ...d, error }));
        throw new ShownError(error.message, { cause: e });
      }
      if (isStale(e) && (await writes.reload()))
        setDraft((d) => redraft(d, writes.current(row.id) ?? d.account));
      throw e;
    }
    if (await writes.reload()) writes.repick([row.account]);
  };
  const save = () => {
    const field = invalidField(draft);
    if (field) return setDraft((d) => ({ ...d, error: { field } }));
    void writes.run("fields", new Set([row.key]), send, t("accounts.done.saved"));
  };
  return { values, set, save, isDirty: isEdited(draft) };
}

function Fields(props: Props) {
  const { row, writes, held } = props;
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
      <MoreFields
        key={row.id}
        values={values}
        own={held.draft.own}
        read={held.read}
        error={held.draft.error}
        hasValue={hasMore(held.draft)}
        set={set}
      />
      <HStack>
        <Button
          label={t("accounts.fields.save")}
          isLoading={writes.isBusy("fields", new Set([row.key]))}
          isDisabled={writes.busy || !isDirty || !isAvailable(routes.updateCredential)}
          onClick={save}
        />
      </HStack>
    </VStack>
  );
}

/** An account without a stored document takes the switch alone, so it has no fields. */
export function AccountFields(props: Props) {
  if (props.row.account.runtime_only) return null;
  return (
    <>
      <Divider />
      <Fields {...props} />
    </>
  );
}

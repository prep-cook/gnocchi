import { useState } from "react";
import { useConfig } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { useAddGroup } from "../../app/useGroupWrites.ts";
import { familyName } from "../../components/keyFamilies.ts";
import { newGroup, type DraftErrors } from "../../lib/groupDraft.ts";
import type { Family } from "../../lib/providerGroups.ts";
import { changeForm, draftOf, emptyForm, errorsOf, testedPlace, type KeyForm } from "./keyForm.ts";

/**
 * The API key step: what is typed, what is wrong with it, and the group once it is stored. It
 * starts at `family` when the wizard was opened for one.
 */
export function useKeyForm(family: Family = emptyForm.family) {
  const start = { ...emptyForm, family };
  const action = useAction("connect");
  const add = useAddGroup(action);
  const config = useConfig();
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [added, setAdded] = useState("");
  const place = testedPlace(form);
  /** The place where a test found no model list. */
  const [unlisted, setUnlisted] = useState("");
  const isUnlisted = place === unlisted;
  const submit = async () => {
    const found = errorsOf(form, isUnlisted);
    setErrors(found);
    if (Object.keys(found).length) return;
    const group = newGroup(draftOf(form));
    if (await add(form.family, group)) setAdded(group.name ?? familyName(form.family));
  };
  return {
    form,
    errors,
    change: (changes: Partial<KeyForm>) => {
      setForm((f) => changeForm(f, changes));
      setErrors({});
    },
    /** The address has no model list, so the form needs the models. */
    isUnlisted,
    onModelList: (hasList: boolean) => setUnlisted(hasList ? "" : place),
    /** The group is written over the list the config read shows. */
    config,
    busy: action.busy,
    /** The name of the stored group; "" until there is one. */
    added,
    submit: () => void submit(),
    reset: () => {
      setForm(start);
      setErrors({});
      setAdded("");
    },
  };
}

export type KeyFormState = ReturnType<typeof useKeyForm>;

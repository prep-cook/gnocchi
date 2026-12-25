import { useState } from "react";
import { useConfig } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { useAddGroup } from "../../app/useGroupWrites.ts";
import { familyName } from "../../components/keyFamilies.ts";
import { newGroup, type DraftErrors } from "../../lib/groupDraft.ts";
import { draftOf, emptyForm, errorsOf, type KeyForm } from "./keyForm.ts";

/** The API key step: what is typed, what is wrong with it, and the group once it is stored. */
export function useKeyForm() {
  const action = useAction("connect");
  const add = useAddGroup(action);
  const config = useConfig();
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [added, setAdded] = useState("");
  const submit = async () => {
    const found = errorsOf(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    if (await add(form.family, newGroup(draftOf(form))))
      setAdded(form.name.trim() || familyName(form.family));
  };
  return {
    form,
    errors,
    change: (changes: Partial<KeyForm>) => {
      setForm((f) => ({ ...f, ...changes }));
      setErrors({});
    },
    /** The group is written over the list the config read shows. */
    config,
    busy: action.busy,
    /** The name of the stored group; "" until there is one. */
    added,
    submit: () => void submit(),
    reset: () => {
      setForm(emptyForm);
      setErrors({});
      setAdded("");
    },
  };
}

export type KeyFormState = ReturnType<typeof useKeyForm>;

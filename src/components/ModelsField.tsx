// The fields that take model names: several as entries, or one. Both offer the served names on focus
// and take what was typed where it is none of them, such as a `*` pattern.
import { useMemo, useState } from "react";
import { Tokenizer, type TokenizerProps } from "@astryxdesign/core/Tokenizer";
import { Typeahead } from "@astryxdesign/core/Typeahead";
import { t } from "../lib/i18n.ts";
import { modelChoices, pastedNames, withNames } from "../lib/modelNames.ts";

const entry = (name: string) => ({ id: name, label: name });
type Entry = ReturnType<typeof entry>;

/** The names, or what reads them once the field is used. */
type Served = readonly string[] | (() => Promise<readonly string[]>);

type FieldProps = {
  label: string;
  description?: string;
  placeholder?: string;
  status?: TokenizerProps<Entry>["status"];
  /** The names a client can ask for now. */
  served: Served;
};

// As a dialog's selectors: the list opens at the field, not as a sheet over the dialog.
const list = {
  startIcon: "search",
  width: "100%",
  presentation: "popover",
  hasEntriesOnFocus: true,
  debounceMs: 0,
} as const;

/** The names as a source that stays the same while they do. */
function useSource(served: Served, find: (names: string[], query: string) => string[]) {
  const held = typeof served === "function" ? served : served.join("\n");
  return useMemo(() => {
    const read = async () =>
      withNames([], typeof held === "function" ? await held() : held.split("\n"));
    return {
      search: async (query: string) => {
        const names = await read();
        // What was typed must not look like a model that exists.
        const offer = (name: string) =>
          names.includes(name)
            ? entry(name)
            : { id: name, label: t("models.field.typed", { name }) };
        return find(names, query).map(offer);
      },
      bootstrap: async () => (await read()).map(entry),
    };
  }, [held, find]);
}

const typedIn = (target: EventTarget) =>
  target instanceof HTMLInputElement ? target.value.trim() : "";

export function ModelsField({
  models,
  served,
  onChange,
  ...field
}: FieldProps & {
  isRequired?: boolean;
  isOptional?: boolean;
  models: readonly string[];
  onChange: (models: string[]) => void;
}) {
  // Counts the names taken from the open field: a new field starts empty.
  const [taken, setTaken] = useState(0);
  const has = models.join("\n").toLowerCase();
  const find = useMemo(() => {
    const chosen = has.split("\n");
    // A name the field has already offers nothing: Enter would take a longer name in its place.
    return (names: string[], query: string) =>
      query.trim() && chosen.includes(query.trim().toLowerCase()) ? [] : modelChoices(names, query);
  }, [has]);
  const source = useSource(served, find);
  return (
    <Tokenizer
      {...field}
      {...list}
      key={taken}
      searchSource={source}
      value={models.map(entry)}
      onChange={(entries) => {
        const names = entries.map(({ id }) => id);
        const kept = names.filter((name) => models.includes(name));
        onChange(
          withNames(
            kept,
            names.filter((name) => !models.includes(name)),
          ),
        );
      }}
      // The input has one line, and would join the names of several.
      onPaste={(event) => {
        const names = pastedNames(event.clipboardData.getData("text"));
        if (names.length < 2) return;
        event.preventDefault();
        onChange(withNames(models, names));
      }}
      // A name typed without Enter counts too: left out, a client key would open every model.
      onBlur={(event) => {
        const typed = typedIn(event.target);
        if (!typed) return;
        onChange(withNames(models, [typed]));
        setTaken((n) => n + 1);
      }}
    />
  );
}

const servedOnly = (names: string[], query: string) =>
  names.filter((name) => name.toLowerCase().includes(query.trim().toLowerCase()));

/** One model. `isServedOnly` takes no other name than the listed ones, and is never empty. */
export function ModelField({
  model,
  served,
  isServedOnly = false,
  onChange,
  ...field
}: FieldProps & {
  isLoading?: boolean;
  isServedOnly?: boolean;
  model: string;
  onChange: (model: string) => void;
}) {
  const source = useSource(served, isServedOnly ? servedOnly : modelChoices);
  return (
    <Typeahead
      {...field}
      {...list}
      hasClear={!isServedOnly}
      searchSource={source}
      value={model ? entry(model) : null}
      onChange={(item) => onChange(item?.id ?? "")}
      onBlur={(event) => {
        const typed = typedIn(event.target);
        if (!isServedOnly && typed && typed !== model) onChange(typed);
      }}
    />
  );
}

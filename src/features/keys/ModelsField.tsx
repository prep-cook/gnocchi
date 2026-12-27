// The models a key may use, as entries: names and `*` patterns, picked from the served names or
// typed.
import { useMemo, useState } from "react";
import { Tokenizer, type TokenizerProps } from "@astryxdesign/core/Tokenizer";
import { useServedModelNames } from "../../app/useServedModelNames.ts";
import { t } from "../../lib/i18n.ts";
import { modelChoices, namesKept } from "./limits.ts";

const entry = (name: string) => ({ id: name, label: name });

export function ModelsField({
  models,
  status,
  onChange,
}: {
  models: string[];
  status: TokenizerProps<ReturnType<typeof entry>>["status"];
  onChange: (models: string[]) => void;
}) {
  // Counts the names taken from the open field: a new field starts empty.
  const [taken, setTaken] = useState(0);
  // As one string, so that the source stays the same while the names do.
  const served = namesKept(useServedModelNames()).join("\n");
  const has = models.join("\n").toLowerCase();
  const source = useMemo(() => {
    const chosen = has.split("\n").filter(Boolean);
    const names = served ? served.split("\n") : [];
    return {
      // A name the key has already offers nothing: Enter would take a longer name in its place.
      search: (query: string) =>
        chosen.includes(query.trim().toLowerCase()) ? [] : modelChoices(names, query).map(entry),
      bootstrap: () => names.map(entry),
    };
  }, [served, has]);
  return (
    <Tokenizer
      key={taken}
      label={t("keys.limits.models")}
      description={t("keys.limits.modelsHint")}
      placeholder={t("keys.limit.none")}
      width="100%"
      // As the dialog's selectors: the list opens at the field, not as a sheet over the dialog.
      presentation="popover"
      hasEntriesOnFocus
      debounceMs={0}
      searchSource={source}
      value={models.map(entry)}
      status={status}
      onChange={(entries) => onChange(namesKept(entries.map(({ label }) => label)))}
      // A name typed without Enter counts too: left out, the key would open every model.
      onBlur={(event) => {
        const typed = event.target instanceof HTMLInputElement ? event.target.value : "";
        if (!typed.trim()) return;
        onChange(namesKept([...models, typed]));
        setTaken((n) => n + 1);
      }}
    />
  );
}

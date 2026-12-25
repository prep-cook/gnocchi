import { useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { VStack } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import { FormDialog } from "../../components/FormDialog.tsx";
import { list, t } from "../../lib/i18n.ts";
import { FamilyField, problem, type DialogStart } from "./AddAliasDialog.tsx";
import type { Channel } from "./modelConfig.ts";

/** The exclusion form: a model ID or a `*` pattern. Mounted only while open. */
export function ExcludeDialog({
  start,
  isExcluded,
  stillServing,
  busy,
  exclude,
  onClose,
}: {
  start: DialogStart;
  /** True when nothing is left to exclude. */
  isExcluded: (channel: Channel, pattern: string) => boolean;
  /** The key groups that go on serving the model, because the server cannot exclude it there. */
  stillServing: (pattern: string) => string[];
  busy: boolean;
  /** Writes the new list; true when it was stored. */
  exclude: (channel: Channel, pattern: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [channel, setChannel] = useState(start.channel);
  const [draft, setDraft] = useState(start.model ?? "");
  const [error, setError] = useState("");
  const submit = async () => {
    // `**` matches what `*` does, and marks a key's list: see exclusions.ts.
    const pattern = draft.trim().replace(/\*+/g, "*");
    if (!pattern) return setError(t("models.exclude.required"));
    if (isExcluded(channel, pattern)) return setError(t("models.exclude.duplicate"));
    if (await exclude(channel, pattern)) onClose();
  };
  const serving = stillServing(draft);
  return (
    <FormDialog
      title={t("models.exclude.title")}
      submitLabel={t("models.exclude.submit")}
      busy={busy}
      onSubmit={() => void submit()}
      onClose={onClose}
    >
      <VStack gap={3}>
        <FamilyField
          value={channel}
          onChange={(next) => {
            setChannel(next);
            setError("");
          }}
        />
        <TextInput
          label={t("models.exclude.field")}
          description={t("models.exclude.hint")}
          placeholder={t("models.exclude.placeholder")}
          value={draft}
          onChange={(value) => {
            setDraft(value);
            setError("");
          }}
          onEnter={() => void submit()}
          status={problem(error)}
        />
        {serving.length > 0 && (
          <Banner
            status="warning"
            title={t("models.exclude.stillServing", { groups: list(serving) })}
            description={t("models.exclude.stillServingHint")}
          />
        )}
      </VStack>
    </FormDialog>
  );
}

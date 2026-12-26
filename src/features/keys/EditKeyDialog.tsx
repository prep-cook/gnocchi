import { useState } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useClientKeyWrite } from "../../app/serverQueries.ts";
import { useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { revealClientKey, saveClientKey, type ClientKey } from "../../lib/api/clientKeys.ts";
import { holdsKey } from "../../lib/clientKeys.ts";
import { equal } from "../../lib/compare.ts";
import { t } from "../../lib/i18n.ts";
import { roles } from "../../themes/site/roles.ts";
import { LimitFields } from "./LimitFields.tsx";
import { draftOf, specOf } from "./limits.ts";
import { dateProblem, saveForm, statusAt, type Problem } from "./refusal.ts";

/**
 * One key's name and limits; an empty name removes it. `name` is what the row called the key when
 * it asked, `resource` the revision the save is conditional on, and `held` the keys the table shows
 * in full. A new name is compared with those and with this key, which is read for it.
 */
export function EditKeyDialog({
  resource,
  name,
  held,
  nextReset,
  onClose,
}: {
  resource: ClientKey;
  name: string;
  held: string[];
  nextReset: string | undefined;
  onClose: () => void;
}) {
  const action = useAction("keys");
  const write = useClientKeyWrite(action);
  const [label, setLabel] = useState(resource.description ?? "");
  const [limits, setLimits] = useState(() => draftOf(resource.spec));
  const [problem, setProblem] = useState<Problem | null>(null);
  /** True stops the save: the name holds a key, or this one could not be read to tell. */
  const isRefused = async (name: string) => {
    let refused = true;
    await action.run(async () => {
      refused = holdsKey(name, [await revealClientKey(resource.id), ...held]);
      if (refused) setProblem({ field: "name", message: t("keys.name.holdsKey") });
    });
    return refused;
  };
  const save = async () => {
    const next = label.trim();
    const isRenamed = next !== (resource.description ?? "");
    if (isRenamed && next && (await isRefused(next))) return;
    const found = dateProblem(limits);
    if (found) return setProblem(found);
    const spec = specOf(resource.spec, limits);
    if (!isRenamed && equal(spec, resource.spec)) return onClose();
    const store = () => saveClientKey(resource, spec, next);
    if (!(await saveForm(write, store, ["tokens", "reset", "expiry"], setProblem))) return;
    action.saved(t("keys.edit.saved"));
    onClose();
  };
  return (
    <FormDialog
      title={t("keys.edit.title", { key: name })}
      submitLabel={t("keys.edit.submit")}
      busy={action.busy}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <TextInput
          label={t("keys.add.name")}
          width="100%"
          value={label}
          status={statusAt(problem, "name")}
          onChange={(value) => {
            setLabel(value);
            setProblem(null);
          }}
          onEnter={() => void save()}
        />
        <LimitFields
          draft={limits}
          problem={problem}
          // The stored count's reset says nothing of another period, or of no limit.
          nextReset={
            limits.tokens !== null && limits.reset === resource.spec.limit?.reset
              ? nextReset
              : undefined
          }
          onChange={(draft) => {
            setLimits(draft);
            setProblem(null);
          }}
        />
      </VStack>
    </FormDialog>
  );
}

// The management key as a row of the Access settings: a new one, typed twice. Storing it ends every
// session of the dashboard, this one too.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { keptDraft, rereadConfig } from "../../app/serverQueries.ts";
import { useSession } from "../../app/Session.tsx";
import { useAction } from "../../app/useAction.ts";
import { FormDialog } from "../../components/FormDialog.tsx";
import { KeyField } from "../../components/KeyField.tsx";
import { Bone } from "../../components/LineSkeleton.tsx";
import { replaceConfigValue, type Config } from "../../lib/api/config.ts";
import { storedValue } from "../../lib/configPath.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { newKeyProblem, type KeyProblem } from "./managementKey.ts";

const PATH = "management/secret-key";

const problemText: Record<KeyProblem["problem"], () => string> = {
  required: () => t("app.signIn.keyRequired"),
  invalid: () => t("config.secretKey.invalid"),
  hash: () => t("config.secretKey.hash"),
  mismatch: () => t("config.secretKey.mismatch"),
};

type Props = {
  config: Config;
  /** Settings holds changes that signing out drops. */
  hasUnsaved: boolean;
  onClose: () => void;
};

function ManagementKeyDialog({ config, hasUnsaved, onClose }: Props) {
  const { sessionsEnded } = useSession();
  const queryClient = useQueryClient();
  const action = useAction("config");
  const [key, setKey] = useState("");
  const [again, setAgain] = useState("");
  const [problem, setProblem] = useState<KeyProblem | null>(null);
  const failureAt = (field: KeyProblem["field"]) =>
    problem?.field === field ? problemText[problem.problem]() : "";
  const typed = (set: (value: string) => void) => (value: string) => {
    set(value);
    setProblem(null);
  };

  const save = () => {
    const found = newKeyProblem(key, again);
    if (found) return setProblem(found);
    void action.run(async () => {
      try {
        await replaceConfigValue(PATH, storedValue(config, PATH), key);
      } catch (e) {
        void rereadConfig(queryClient, false);
        throw keptDraft(e);
      }
      sessionsEnded();
      notify("success", t("config.secretKey.done"));
    });
  };

  return (
    <FormDialog
      title={t("config.secretKey.title")}
      submitLabel={t("config.secretKey.save")}
      busy={action.busy}
      onSubmit={save}
      onClose={onClose}
    >
      <VStack gap={roles.gap.card}>
        <Text>{t("config.secretKey.effect")}</Text>
        {/* The API does not say whether the server has one in its environment, so always say it. */}
        <Text>{t("config.secretKey.variable")}</Text>
        {hasUnsaved && <Text>{t("config.secretKey.unsaved")}</Text>}
        <KeyField
          label={t("config.secretKey.new")}
          kind="new"
          secret={key}
          failure={failureAt("key")}
          onChange={typed(setKey)}
          submit={save}
        />
        <KeyField
          label={t("config.secretKey.again")}
          kind="new"
          hasAutoFocus={false}
          secret={again}
          failure={failureAt("again")}
          onChange={typed(setAgain)}
          submit={save}
        />
      </VStack>
    </FormDialog>
  );
}

export function SetManagementKey({
  config,
  hasUnsaved,
}: {
  /** Undefined while it loads. */
  config: Config | undefined;
  hasUnsaved: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  if (!config) return <Bone width={layout.shortControlWidth} height={layout.headerControl} />;
  return (
    <>
      <Button label={t("config.secretKey.set")} variant="secondary" onClick={() => setOpen(true)} />
      {isOpen && (
        <ManagementKeyDialog
          config={config}
          hasUnsaved={hasUnsaved}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

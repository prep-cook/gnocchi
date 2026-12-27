import { CodeBlock } from "@astryxdesign/core/CodeBlock";
import { toml } from "@astryxdesign/core/CodeBlock/languages/toml";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Text } from "@astryxdesign/core/Text";
import { ModelField } from "../../components/ModelsField.tsx";
import { base } from "../../lib/api/client.ts";
import { mask } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { snippet } from "../../lib/toolSetup.ts";
import { roles } from "../../themes/site/roles.ts";
import { isLocalHost, toolTarget } from "./address.ts";
import type { Tool } from "./tool.ts";
import type { KeyChoice } from "./useKeyChoice.ts";

const local = isLocalHost(location.hostname);

/** What the setup text itself does not say, and that the copy is not the masked text shown. */
function note(tool: Tool) {
  if (tool === "Claude Code") return t("use.note.claudeCode");
  if (tool === "Cursor") return t("use.note.cursor");
  return t("use.note.fullKey");
}

const language = (tool: Tool) => {
  switch (tool) {
    case "Codex CLI":
      return toml;
    case "OpenAI SDK":
    case "Anthropic SDK":
      return "python";
    case "Cursor":
      return "plaintext";
    default:
      return "bash";
  }
};

/** The tools whose setup names a model. */
const namesModel = (tool: Tool) => tool !== "Cursor" && tool !== "curl";

function modelProblem(choice: KeyChoice) {
  if (choice.failed) return t("use.settings.modelsFailed");
  if (!choice.checking && !choice.models.length) return t("use.settings.noModels");
  return undefined;
}

/** Step 2: the setup text with the key masked; its copy button copies it with the full key. */
export function SettingsStep({ tool, choice }: { tool: Tool; choice: KeyChoice }) {
  const { copy, isCopied } = useClipboard();
  const target = toolTarget(tool, base, local);
  const copySettings = async () => {
    const key = await choice.reveal();
    if (!key) return;
    const ok = await copy(snippet(tool, target, key, choice.model));
    notify(ok ? "success" : "error", ok ? t("use.settings.copied") : t("use.settings.copyFailed"));
  };
  return (
    <FormLayout>
      {namesModel(tool) && (
        <ModelField
          label={t("use.settings.model")}
          served={choice.models}
          isServedOnly
          model={choice.model}
          isLoading={choice.checking}
          description={modelProblem(choice)}
          onChange={choice.onModel}
        />
      )}
      <CodeBlock
        title={tool}
        code={snippet(tool, target, mask(choice.key), choice.model)}
        language={language(tool)}
        width="100%"
        size="sm"
        isWrapped
        hasLanguageLabel={false}
        hasCopyButton={false}
        endContent={
          <IconButton
            label={t("use.settings.copy")}
            tooltip={t("use.settings.copy")}
            variant="ghost"
            size="sm"
            icon={<Icon icon={isCopied ? "check" : "copy"} size="sm" />}
            isLoading={choice.revealing}
            onClick={() => void copySettings()}
          />
        }
      />
      <Text type={roles.textType.supporting} color="secondary">
        {note(tool)}
      </Text>
    </FormLayout>
  );
}

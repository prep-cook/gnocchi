// "Set up a tool", a wizard of three steps: choose the tool, copy its settings, test the key.
// The tool and the key live in the hash (`tool`, `key`), so a key row opens it with its own key;
// the step stays component state, so every opening starts at the first one.
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon, type IconProps } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { useClientKeys } from "../../app/serverQueries.ts";
import { useHashParams } from "../../app/useHashRoute.ts";
import { useKeyTest } from "../../app/useKeyTest.ts";
import { icons } from "../../components/icons.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { Choices, Wizard } from "../../components/Wizard.tsx";
import { keyName } from "../../lib/clientKeys.ts";
import { flag } from "../../lib/firstRun.ts";
import { t } from "../../lib/i18n.ts";
import { tools } from "../../lib/toolSetup.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { SettingsStep } from "./SettingsStep.tsx";
import { TestResult } from "./TestResult.tsx";
import { toolFromParam, toolParam, type Tool } from "./tool.ts";
import { useKeyChoice } from "./useKeyChoice.ts";

const TOOL_ICONS = {
  "Claude Code": providerIcon("claude"),
  "Codex CLI": providerIcon("codex"),
  Cursor: icons.editor,
  "OpenAI SDK": providerIcon("openai"),
  "Anthropic SDK": providerIcon("claude"),
  curl: icons.terminal,
} satisfies Record<Tool, IconProps["icon"]>;
const TOOLS = tools.map((tool) => ({ id: tool, name: tool, icon: TOOL_ICONS[tool] }));
const LAST_STEP = 2;

/** The wizard's state: the step, the tool and key of the hash, and the last step's test. */
function useSetUp() {
  const query = useClientKeys();
  const [params, setParams] = useHashParams();
  const [step, setStep] = useState(0);
  const tool = toolFromParam(params.tool);
  const choice = useKeyChoice(query.data?.resources, params.key, tool);
  const { result, test } = useKeyTest();
  // The first-run card counts its test step done once a test here has served models.
  useEffect(() => {
    if (result.status === "ready") flag.set("start-test", "1");
  }, [result.status]);
  const isFailed = step === LAST_STEP && result.status === "failed";

  /** Continue reads the key; reaching the last step, or retrying there, tests it. */
  const next = async () => {
    const key = await choice.reveal();
    if (!key) return;
    if (step > 0) void test(key);
    setStep(Math.min(step + 1, LAST_STEP));
  };

  return {
    query,
    step,
    back: () => setStep(step - 1),
    next: () => void next(),
    tool,
    onTool: (tool: string) => setParams({ tool: toolParam(tool as Tool) }, "replace"),
    /** The address names a key that was revoked. */
    isKeyGone: !!params.key && !choice.id,
    onKey: (key: string) => {
      setParams({ key }, "replace");
      // What the later steps show belongs to the key that is gone.
      setStep(0);
    },
    choice,
    result,
    isFailed,
  };
}

type SetUp = ReturnType<typeof useSetUp>;

/** Why no step can go on: the keys could not be read, the one named is gone, or there is none. */
function blockerOf({ query, isKeyGone, onKey }: SetUp) {
  if (query.isError)
    return (
      <ReadError error={query.error} what={t("use.page.what")} retry={() => void query.refetch()} />
    );
  const hasKeys = !!query.data?.resources.length;
  if (query.data && isKeyGone)
    return (
      <VStack gap={5}>
        <EmptyState
          icon={<Icon icon={icons.keys} size="lg" />}
          title={t("use.gone.title")}
          description={hasKeys ? undefined : t("use.gone.none")}
          headingLevel={roles.heading.card}
        />
        {hasKeys && (
          <Choices
            title={t("use.gone.choose")}
            items={query.data.resources.map((key) => ({
              id: key.id,
              name: keyName(key),
              icon: icons.keys,
            }))}
            chosen=""
            onChoose={onKey}
          />
        )}
      </VStack>
    );
  if (query.data && !hasKeys)
    return (
      <EmptyState
        icon={<Icon icon={icons.keys} size="lg" />}
        title={t("keys.empty.title")}
        description={t("keys.empty.description")}
        headingLevel={roles.heading.card}
      />
    );
  return null;
}

function StepBody({ setUp }: { setUp: SetUp }) {
  if (setUp.step === 0)
    return (
      <Choices
        title={t("use.choose.title")}
        columns={{ minWidth: layout.toolCardMin, max: 2 }}
        items={TOOLS}
        chosen={setUp.tool}
        onChoose={setUp.onTool}
      />
    );
  if (setUp.step === 1) return <SettingsStep tool={setUp.tool} choice={setUp.choice} />;
  return (
    // The region stays while its content changes, so the result is announced.
    <VStack role="status">
      <TestResult result={setUp.result} />
    </VStack>
  );
}

export function SetUpTool({ onClose }: { onClose: () => void }) {
  const setUp = useSetUp();
  const { step, isFailed, choice, query, result } = setUp;
  const blocker = blockerOf(setUp);
  const isDone = step === LAST_STEP && !isFailed;
  const nextLabel = isDone
    ? t("use.steps.done")
    : isFailed
      ? t("use.test.again")
      : t("use.steps.continue");
  return (
    <Wizard
      title={t("use.page.title")}
      label={t("use.steps.label")}
      steps={[t("use.steps.tool"), t("use.steps.settings"), t("use.steps.test")]}
      at={step}
      isFailed={isFailed}
      onClose={onClose}
      back={
        step ? (
          <Button label={t("use.steps.back")} onClick={setUp.back} />
        ) : (
          <Button label={t("app.dialog.cancel")} onClick={onClose} />
        )
      }
      next={
        !blocker && (
          <Button
            label={nextLabel}
            variant="primary"
            isLoading={
              choice.revealing ||
              query.isPending ||
              (step === LAST_STEP && result.status === "testing")
            }
            onClick={isDone ? onClose : setUp.next}
          />
        )
      }
    >
      {blocker ?? <StepBody setUp={setUp} />}
    </Wizard>
  );
}

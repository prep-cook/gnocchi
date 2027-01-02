// The "Test" button beside an upstream key field and what it found, on the group form and the
// wizard's key step.
import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { t } from "../lib/i18n.ts";
import { roles } from "../themes/site/roles.ts";
import {
  createKeyTest,
  skippedProxy,
  testKey,
  type KeyInput,
  type KeyProblem,
  type KeyTestState,
} from "../lib/upstreamKey.ts";
import { StateText, type State } from "./Titled.tsx";

/** `onModelList` is told whether the tested address has a model list, once an answer shows it. */
export function useUpstreamKeyTest(input: KeyInput, onModelList: (hasList: boolean) => void) {
  const [result, setResult] = useState<KeyTestState>({ status: "idle" });
  const [test] = useState(() => createKeyTest(setResult));
  // Kept in memory only, to tell a changed key or address from the tested one.
  const about = JSON.stringify(input);
  useEffect(() => test.follow(about), [test, about]);
  return {
    result,
    skippedProxy: skippedProxy(input, result),
    run: () => void test.run(about, () => testKey(input), onModelList),
  };
}

export type UpstreamKeyTest = ReturnType<typeof useUpstreamKeyTest>;

/** `field` names the key in the button's accessible name, where a form may hold several. */
export function TestButton({ test, field }: { test: UpstreamKeyTest; field?: string }) {
  const word = t("providers.keyTest.test");
  return (
    <Button
      label={field ? t("app.row.action", { action: word, name: field }) : word}
      variant="secondary"
      isLoading={test.result.status === "testing"}
      onClick={test.run}
    >
      {word}
    </Button>
  );
}

const problems: Record<KeyProblem, () => string> = {
  noKey: () => t("providers.keyTest.noKey"),
  noUrl: () => t("providers.keyTest.noUrl"),
  badUrl: () => t("providers.keyTest.badUrl"),
  noList: () => t("providers.keyTest.noList"),
  moved: () => t("providers.keyTest.moved"),
  notInUse: () => t("providers.keyTest.notInUse"),
};

function words(result: KeyTestState): [State, string] | undefined {
  if (result.status === "works")
    return ["ready", t("providers.keyTest.works", { count: result.models.length })];
  if (result.status === "refused") {
    const { code: status, message } = result;
    return [
      "attention",
      message
        ? t("providers.keyTest.refused", { status, message })
        : t("providers.keyTest.refusedStatus", { status }),
    ];
  }
  if (result.status === "noModelList") return ["attention", t("providers.keyTest.noModelList")];
  if (result.status === "notList") return ["attention", t("providers.keyTest.notList")];
  if (result.status === "unreachable") return ["waiting", t("providers.keyTest.unreachable")];
  if (result.status === "untestable") return ["info", problems[result.problem]()];
  if (result.status === "error") return ["attention", result.message];
  return undefined;
}

/** The result under the field, and the listed models' way into the model field where there is one. */
export function TestResult({
  test,
  onUse,
}: {
  test: UpstreamKeyTest;
  onUse?: (models: string[]) => void;
}) {
  const { result } = test;
  const shown = words(result);
  // Always there, so a screen reader hears a result arrive in it.
  return (
    <VStack role="status">
      {shown && (
        <HStack gap={2} vAlign="center" hAlign="between" wrap="wrap">
          <StateText state={shown[0]}>{shown[1]}</StateText>
          {onUse && result.status === "works" && result.models.length > 0 && (
            <Button
              label={t("providers.keyTest.use")}
              variant="ghost"
              size="sm"
              onClick={() => onUse(result.models)}
            />
          )}
        </HStack>
      )}
      {test.skippedProxy && (
        <Text type={roles.textType.supporting} color="secondary">
          {t("providers.keyTest.noProxy")}
        </Text>
      )}
    </VStack>
  );
}

// What a row draws of its key's state and limit.
import * as stylex from "@stylexjs/stylex";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { StateText } from "../../components/Titled.tsx";
import type { ClientKey } from "../../lib/api/clientKeys.ts";
import type { ClientKeyUsage } from "../../lib/api/keyLimit.ts";
import { keyName } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { stateOf } from "../../lib/keyWords.ts";
import { barVariant } from "../../lib/triage.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { detailWords, usedOf } from "./limits.ts";

const styles = stylex.create({
  // On a phone the state and the percent keep their room, and the words between them give way.
  fixed: { flexShrink: 0 },
  cut: { minWidth: 0 },
});

export function State({ usage }: { usage: ClientKeyUsage | undefined }) {
  const state = stateOf(usage?.state);
  if (!state) return <Text color="secondary">—</Text>;
  return <StateText state={state.look}>{state.word()}</StateText>;
}

export const Quiet = ({ children }: { children: string }) => (
  <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers maxLines={1}>
    {children}
  </Text>
);

const Percent = ({ used }: { used: number }) => (
  <Text hasTabularNumbers>{t("keys.limit.percent", { used })}</Text>
);

/** A phone row's second line: the state, the words and the percent. */
export function Line({
  resource,
  usage,
}: {
  resource: ClientKey;
  usage: ClientKeyUsage | undefined;
}) {
  const { words, percent } = usedOf(resource.spec, usage);
  return (
    <HStack gap={2} vAlign="center" width="100%">
      <HStack xstyle={styles.fixed}>
        <State usage={usage} />
      </HStack>
      <StackItem size="fill" xstyle={styles.cut}>
        <Quiet>{words}</Quiet>
      </StackItem>
      {percent !== null && (
        <HStack xstyle={styles.fixed}>
          <Percent used={percent} />
        </HStack>
      )}
    </HStack>
  );
}

type LimitProps = {
  resource: ClientKey;
  usage: ClientKeyUsage | undefined;
  isStacked: boolean;
};

/**
 * The bar, what is used of the limit and the percent: on one line, or where there is no room for
 * one, the bar over the words.
 */
function LimitUse({ resource, usage, isStacked }: LimitProps) {
  const { words, percent } = usedOf(resource.spec, usage);
  if (percent === null) return <Quiet>{words}</Quiet>;
  const bar = (
    <ProgressBar
      label={t("keys.limit.of", { key: keyName(resource) })}
      isLabelHidden
      value={percent}
      variant={barVariant(percent)}
    />
  );
  if (isStacked)
    return (
      <VStack gap={1} width="100%">
        {bar}
        <HStack gap={2} vAlign="center">
          <StackItem size="fill" xstyle={styles.cut}>
            <Quiet>{words}</Quiet>
          </StackItem>
          <Percent used={percent} />
        </HStack>
      </VStack>
    );
  return (
    <HStack gap={3} vAlign="center">
      <StackItem size="fill">{bar}</StackItem>
      <VStack width={layout.columns.limitWords} hAlign="end">
        <Quiet>{words}</Quiet>
      </VStack>
      <VStack width={layout.columns.percent} hAlign="end">
        <Percent used={percent} />
      </VStack>
    </HStack>
  );
}

/**
 * The used-of-limit cell; its tooltip has large amounts of money in full, when the count starts anew
 * and what else limits the key.
 */
export function Limit(props: LimitProps) {
  const lines = detailWords(props.resource.spec, props.usage);
  if (!lines.length) return <LimitUse {...props} />;
  const detail = lines.map((line) => <VStack key={line}>{line}</VStack>);
  return (
    <Tooltip content={detail} hasHoverIndication={false}>
      <VStack width="100%">
        <LimitUse {...props} />
      </VStack>
    </Tooltip>
  );
}

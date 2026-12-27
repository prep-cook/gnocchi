// What a row draws of its key's state and limit.
import * as stylex from "@stylexjs/stylex";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { StateText } from "../../components/Titled.tsx";
import type { ClientKey, ClientKeyUsage } from "../../lib/api/clientKeys.ts";
import { keyName } from "../../lib/clientKeys.ts";
import { t } from "../../lib/i18n.ts";
import { percentUsed, stateOf } from "../../lib/keyWords.ts";
import { barVariant } from "../../lib/triage.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { detailWords, usedWords } from "./limits.ts";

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

/** The limit, the use of it in words, and the percent where the use is read. */
function limitOf(resource: ClientKey, usage: ClientKeyUsage | undefined) {
  const tokens = resource.spec.limit?.tokens;
  if (tokens === undefined) return { words: t("keys.limit.none"), used: null };
  const used = usage?.used;
  return {
    words: usedWords(used, tokens),
    used: used === null || used === undefined ? null : percentUsed(used, tokens),
  };
}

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
  const { words, used } = limitOf(resource, usage);
  return (
    <HStack gap={2} vAlign="center" width="100%">
      <HStack xstyle={styles.fixed}>
        <State usage={usage} />
      </HStack>
      <StackItem size="fill" xstyle={styles.cut}>
        <Quiet>{words}</Quiet>
      </StackItem>
      {used !== null && (
        <HStack xstyle={styles.fixed}>
          <Percent used={used} />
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
 * The bar, the tokens used of the limit and the percent: on one line, or where there is no room for
 * one, the bar over the words.
 */
function LimitUse({ resource, usage, isStacked }: LimitProps) {
  const { words, used } = limitOf(resource, usage);
  if (used === null) return <Quiet>{words}</Quiet>;
  const bar = (
    <ProgressBar
      label={t("keys.limit.of", { key: keyName(resource) })}
      isLabelHidden
      value={used}
      variant={barVariant(used)}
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
          <Percent used={used} />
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
        <Percent used={used} />
      </VStack>
    </HStack>
  );
}

/**
 * The used-of-limit cell; its tooltip says when the count starts anew and what else limits the key.
 */
export function Limit(props: LimitProps) {
  const lines = detailWords(props.resource.spec, props.usage?.resets_at);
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

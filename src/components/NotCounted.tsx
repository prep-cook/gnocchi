import { Button } from "@astryxdesign/core/Button";
import { HStack, StackItem } from "@astryxdesign/core/Layout";
import { Text } from "@astryxdesign/core/Text";
import { t } from "../lib/i18n.ts";
import { roles } from "../themes/site/roles.ts";

/** Traffic that the numbers beside it lack or have from an earlier read, and the way to reread. */
export function NotCounted({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <HStack gap={2} vAlign="center" wrap="nowrap">
      <StackItem size="fill">
        <Text type={roles.textType.supporting} color="secondary">
          {text}
        </Text>
      </StackItem>
      {retry && (
        <Button
          label={t("app.read.retry")}
          variant={roles.rowAction.variant}
          size={roles.rowAction.size}
          onClick={retry}
        />
      )}
    </HStack>
  );
}

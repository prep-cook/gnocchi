import * as stylex from "@stylexjs/stylex";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack } from "@astryxdesign/core/Layout";
import { TableCell } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import { roles } from "../themes/site/roles.ts";
import { stepIcon, stepName, type AnyStep } from "./steps.ts";

const styles = stylex.create({
  band: { backgroundColor: colorVars["--color-background-muted"] },
});

/** The one cell of a group's header row (Accounts, Provider keys, Models): the button that folds it. */
export function GroupHeader<S extends AnyStep>({
  step,
  count,
  label,
  isFolded,
  onFold,
}: {
  step: S;
  count: number;
  /** The group with its count in words, for a reader who cannot see the badge beside the name. */
  label: string;
  isFolded: boolean;
  onFold: (step: S) => void;
}) {
  return (
    <TableCell colSpan={999} xstyle={styles.band}>
      <Button
        label={label}
        variant="ghost"
        size="sm"
        aria-expanded={!isFolded}
        onClick={() => onFold(step)}
      >
        <HStack gap={2} vAlign="center" wrap="nowrap">
          <Icon icon={isFolded ? ChevronRight : ChevronDown} size="sm" color="secondary" />
          <Icon {...stepIcon(step)} size="sm" />
          <Text type={roles.textType.body} weight={roles.textWeight.emphasis}>
            {stepName(step)}
          </Text>
          <Badge variant="neutral" label={String(count)} />
        </HStack>
      </Button>
    </TableCell>
  );
}

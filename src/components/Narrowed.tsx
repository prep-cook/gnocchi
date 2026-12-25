// A list that its search or filter narrows: how many rows are left, at the end of the toolbar, and
// what it says when none are. Both clear the search and the filter.
import { useEffect } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useAnnounce } from "@astryxdesign/core/hooks";
import { HStack } from "@astryxdesign/core/Layout";
import { Icon } from "@astryxdesign/core/Icon";
import { Text } from "@astryxdesign/core/Text";
import { t } from "../lib/i18n.ts";
import { roles } from "../themes/site/roles.ts";
import { icons } from "./icons.ts";

/** `count` undefined: nothing narrows the list, or its rows are not here yet. */
export function ResultCount({
  count,
  onClear,
}: {
  count: number | undefined;
  onClear: () => void;
}) {
  const announce = useAnnounce({ hasReplace: true });
  const words = count === undefined ? "" : t("app.results.count", { count });
  // With no rows left the empty state speaks.
  useEffect(() => {
    if (count) announce(words);
  }, [announce, count, words]);
  if (count === undefined) return null;
  return (
    <HStack gap={2} vAlign="center">
      <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers>
        {words}
      </Text>
      <Button label={t("app.results.clear")} variant="ghost" size="sm" onClick={onClear} />
    </HStack>
  );
}

export function NoMatch({ title, onClear }: { title: string; onClear?: () => void }) {
  return (
    <EmptyState
      icon={<Icon icon={icons.search} size="lg" />}
      title={title}
      headingLevel={roles.heading.section}
      actions={onClear && <Button label={t("app.results.clearFilters")} onClick={onClear} />}
    />
  );
}

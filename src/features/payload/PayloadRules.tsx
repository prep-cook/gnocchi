// Payload rules: which requests get changed, and how. The rows keep the order in which the server
// applies the rules; one opens in the details panel (a bottom sheet on phones).
import { useRef, type RefObject } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import { icons } from "../../components/icons.ts";
import { AddButton } from "../../app/AddButton.tsx";
import { PageFrame } from "../../app/PageFrame.tsx";
import { useHashParams } from "../../app/useHashRoute.ts";
import { ResultCount } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { removeConfirmed } from "../../lib/api/configRemoval.ts";
import { t } from "../../lib/i18n.ts";
import { matchesWords } from "../../lib/search.ts";
import { roles } from "../../themes/site/roles.ts";
import { AddRuleDialog } from "./AddRuleDialog.tsx";
import { RemoveRuleDialog } from "./RemoveRuleDialog.tsx";
import { RulePanel } from "./RulePanel.tsx";
import { RuleTable } from "./RuleTable.tsx";
import { fieldsOf, type RuleRow } from "./rules.ts";
import { useRemoveRule } from "./useRemoveRule.ts";
import { rulesPath, useRules } from "./useRules.ts";
import { modelNames } from "./words.ts";

const search = (rows: RuleRow[], query: string) =>
  rows.filter(({ rule }) => matchesWords([modelNames(rule), ...fieldsOf(rule)], query));

/** The page's state: hash keys (search, open rule, add form), the rules as rows, the removal. */
function usePayloadPage(addRef: RefObject<HTMLButtonElement | null>) {
  const [params, setParams] = useHashParams();
  const rules = useRules();
  const { rows, change, action } = rules;
  const removal = useRemoveRule({
    rows,
    busy: action.busy,
    addRef,
    remove: async ({ kind, index, rule }) => {
      const ok = await change(
        kind,
        (stored) => removeConfirmed(stored, index, rule, rulesPath(kind)),
        t("payload.remove.removed"),
      );
      // Every later rule of the kind moves up one place, so the open key no longer names it.
      if (ok) setParams({ rule: undefined }, "replace");
      return ok;
    },
  });
  return {
    ...rules,
    query: params.q ?? "",
    setQuery: (q: string | undefined) => setParams({ q }, "replace"),
    setOpen: (key: string | undefined) => setParams({ rule: key }, "push"),
    isAdding: params.open === "add",
    setAdding: (on: boolean) => setParams({ open: on ? "add" : undefined }, "push"),
    removal,
    shown: rows && search(rows, params.q ?? ""),
    open: rows?.find((row) => row.key === params.rule),
  };
}

type Page = ReturnType<typeof usePayloadPage>;

/** Why there is no row: no rule yet, or none that the search finds. */
function Empty({ page }: { page: Page }) {
  if (!page.rows?.length)
    return (
      <EmptyState
        icon={<Icon icon={icons.payload} size="lg" />}
        title={t("payload.empty.title")}
        description={t("payload.empty.description")}
        headingLevel={roles.heading.section}
      />
    );
  return (
    <EmptyState
      icon={<Icon icon={icons.search} size="lg" />}
      title={t("payload.empty.noMatch")}
      headingLevel={roles.heading.section}
      actions={
        <Button
          label={t("payload.empty.clear")}
          variant="secondary"
          onClick={() => page.setQuery(undefined)}
        />
      }
    />
  );
}

/** Read error, then the table. */
function Body({ page }: { page: Page }) {
  const { config, shown, open, removal } = page;
  return (
    <>
      {config.isError && (
        <ReadError
          error={config.error}
          what={t("payload.page.what")}
          retry={() => void config.refetch()}
        />
      )}
      {(config.isPending || shown) && (
        <RuleTable
          rows={shown}
          empty={<Empty page={page} />}
          openKey={open?.key}
          focus={removal.focus}
          onOpen={(row) => page.setOpen(row.key)}
          onRemove={removal.request}
        />
      )}
    </>
  );
}

const panelOf = (page: Page) => {
  const { open, removal } = page;
  if (!open) return undefined;
  const onClose = () => page.setOpen(undefined);
  return {
    label: t("payload.panel.label"),
    content: <RulePanel row={open} onRemove={() => removal.request(open)} onClose={onClose} />,
    onClose,
  };
};

export default function PayloadRules() {
  const addRef = useRef<HTMLButtonElement>(null);
  const page = usePayloadPage(addRef);
  const { rows, action, change, removal } = page;
  return (
    <PageFrame
      title={t("payload.page.title")}
      // Drawn, disabled, while the config loads, so the header does not grow when it arrives.
      actions={
        <AddButton
          ref={addRef}
          label={t("payload.page.add")}
          isDisabled={!rows}
          onClick={() => page.setAdding(true)}
        />
      }
      toolbar={
        (page.config.isPending || !!rows?.length) && (
          <HStack gap={2} vAlign="center" wrap="wrap">
            <StackItem size="fill">
              <TextInput
                type="search"
                label={t("payload.page.search")}
                isLabelHidden
                placeholder={t("payload.page.searchHint")}
                value={page.query}
                onChange={page.setQuery}
                startIcon={icons.search}
                hasClear
              />
            </StackItem>
            <ResultCount
              count={page.query && rows?.length ? page.shown?.length : undefined}
              onClear={() => page.setQuery(undefined)}
            />
          </HStack>
        )
      }
      panel={panelOf(page)}
    >
      <Body page={page} />
      {page.isAdding && rows && (
        <AddRuleDialog
          busy={action.busy}
          add={(kind, rule) => change(kind, (stored) => [...stored, rule], t("payload.add.added"))}
          onClose={() => page.setAdding(false)}
        />
      )}
      <RemoveRuleDialog
        dialogRef={removal.dialogRef}
        target={removal.target}
        busy={action.busy}
        onConfirm={() => void removal.confirm()}
        onClose={removal.close}
      />
    </PageFrame>
  );
}

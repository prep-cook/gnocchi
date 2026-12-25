// The accounts list's toolbar in one row: search, provider and status, then what acts on the whole
// list. On a phone the search takes a line of its own, and those actions are in the menu at the
// end of the next one.
import { useRef, useState, type Ref } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@astryxdesign/core/Button";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Spinner } from "@astryxdesign/core/Spinner";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { useQuota } from "../../app/QuotaProvider.tsx";
import { CountedSelector } from "../../components/CountedSelector.tsx";
import { showWord } from "../../components/accountWords.ts";
import { icons } from "../../components/icons.ts";
import { useAvailable } from "../../components/MissingActions.tsx";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { isShow, showOf, shows, type Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { countBy, familiesOf, inScope, type Filters } from "./rows.ts";
import type { Writes } from "./writes.tsx";

const styles = stylex.create({
  hidden: { display: "none" },
});

type SetFilters = (changes: Partial<Filters>) => void;

/** Upload credential JSON files; the field empties again once they are sent. */
export function UploadInput({ writes, ref }: { writes: Writes; ref?: Ref<HTMLInputElement> }) {
  const isAvailable = useAvailable();
  return (
    <FileInput
      ref={ref}
      label={t("accounts.actions.upload")}
      isLabelHidden
      placeholder={t("accounts.actions.upload")}
      accept=".json,application/json"
      isMultiple
      value={[]}
      isLoading={writes.isBusy("upload")}
      isDisabled={!isAvailable(routes.uploadCredentials)}
      onChange={(files) => {
        const list = Array.isArray(files) ? files : files ? [files] : [];
        if (list.length) void writes.upload(list);
      }}
    />
  );
}

/** The family and status Selectors, each option with how many accounts it keeps. */
function FilterSelectors({
  rows,
  filters,
  setFilters,
}: {
  rows: Row[];
  filters: Filters;
  setFilters: SetFilters;
}) {
  const families = familiesOf(rows);
  const familyCounts = countBy(rows, families, (r, p) => r.provider === p);
  // Each status as it would narrow the current family and search.
  const statusCounts = countBy(
    inScope(rows, { ...filters, show: "" }),
    shows,
    (r, s) => showOf(r) === s,
  );
  return (
    <>
      {/* Drawn with one family too, so the row does not grow once the accounts arrive. */}
      <CountedSelector
        label={t("app.list.family")}
        allLabel={t("app.list.allFamilies")}
        value={filters.provider}
        onChange={(provider) => setFilters({ provider })}
        options={families.map((p) => ({
          value: p,
          label: label(p),
          icon: providerIcon(p),
          count: familyCounts.get(p) ?? 0,
        }))}
      />
      <CountedSelector
        label={t("app.list.status")}
        allLabel={t("app.list.anyStatus")}
        value={filters.show}
        onChange={(s) => setFilters({ show: isShow(s) ? s : "" })}
        options={shows.map((s) => ({
          value: s,
          label: showWord(s),
          count: statusCounts.get(s) ?? 0,
        }))}
      />
    </>
  );
}

/** The quota check of every account, and whether it runs. */
export function useCheckAll(rows: Row[], quota: ReturnType<typeof useQuota>) {
  const [checking, setChecking] = useState(false);
  return {
    checking,
    label: checking ? t("accounts.actions.checking") : t("accounts.actions.checkQuotas"),
    isDisabled: !rows.some((r) => quota.canCheck(r.account)),
    run: async () => {
      setChecking(true);
      await quota.checkAll(rows.map((r) => r.account));
      setChecking(false);
    },
  };
}

type CheckAll = ReturnType<typeof useCheckAll>;

/** Upload and the quota check as a phone's menu; the menu's button turns while one of them runs. */
function ListMenu({ writes, check }: { writes: Writes; check: CheckAll }) {
  const isAvailable = useAvailable();
  const input = useRef<HTMLInputElement>(null);
  const isUploading = writes.isBusy("upload");
  const running = isUploading
    ? t("accounts.actions.upload")
    : check.checking
      ? check.label
      : undefined;
  return (
    <>
      {/* Beside the menu, not in it: closing the menu must not take the open file dialog's field. */}
      <VStack xstyle={styles.hidden}>
        <UploadInput writes={writes} ref={input} />
      </VStack>
      <MoreMenu
        label={t("app.list.moreActions")}
        variant="secondary"
        alignment="end"
        icon={running ? <Spinner size="sm" aria-label={running} /> : undefined}
        items={[
          {
            label: t("accounts.actions.upload"),
            icon: icons.upload,
            isDisabled: isUploading || !isAvailable(routes.uploadCredentials),
            onClick: () => input.current?.click(),
          },
          {
            label: check.label,
            icon: icons.refresh,
            isDisabled: check.checking || check.isDisabled,
            onClick: () => void check.run(),
          },
        ]}
      />
    </>
  );
}

function ListButtons({ writes, check }: { writes: Writes; check: CheckAll }) {
  return (
    <HStack gap={2} vAlign="center">
      <UploadInput writes={writes} />
      <Button
        label={check.label}
        icon={<Icon icon={icons.refresh} size="sm" />}
        tooltip={t("accounts.actions.checkQuotasHint")}
        isLoading={check.checking}
        isDisabled={check.isDisabled}
        onClick={() => void check.run()}
      />
    </HStack>
  );
}

export function Toolbar({
  rows,
  filters,
  setFilters,
  check,
  writes,
  isStacked,
}: {
  rows: Row[];
  filters: Filters;
  setFilters: SetFilters;
  check: CheckAll;
  writes: Writes;
  isStacked: boolean;
}) {
  const search = (
    <TextInput
      type="search"
      startIcon={<Icon icon={icons.search} size="sm" />}
      label={t("accounts.filters.search")}
      isLabelHidden
      placeholder={t("accounts.filters.searchHint")}
      value={filters.search}
      onChange={(value) => setFilters({ search: value })}
      hasClear
    />
  );
  return (
    <VStack gap={3}>
      {isStacked && search}
      <HStack gap={isStacked ? 2 : 3} vAlign="center" wrap={isStacked ? "nowrap" : "wrap"}>
        {!isStacked && search}
        <FilterSelectors rows={rows} filters={filters} setFilters={setFilters} />
        <StackItem size="fill" />
        {isStacked ? (
          <ListMenu writes={writes} check={check} />
        ) : (
          <ListButtons writes={writes} check={check} />
        )}
      </HStack>
    </VStack>
  );
}

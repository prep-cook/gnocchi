// The names an account serves, to find and copy one, with those excluded from it marked.
import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { useClipboard } from "@astryxdesign/core/hooks";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { FormDialog } from "../../components/FormDialog.tsx";
import { icons } from "../../components/icons.ts";
import { LineSkeleton } from "../../components/LineSkeleton.tsx";
import { NoMatch, ResultCount } from "../../components/Narrowed.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { RowAction } from "../../components/RowActions.tsx";
import { StateText } from "../../components/Titled.tsx";
import type { Row } from "../../lib/accountRows.ts";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { modelsShown, type AccountModel } from "./models.ts";
import { useAccountModels } from "./queries.ts";

/** The rows' own inset lies outside the column, so the names start on the line of the search. */
const styles = stylex.create({ list: { marginInline: "calc(-1 * var(--spacing-2))" } });

const shapes = ["a", "b", "c", "d"];

const LoadingModels = () => (
  <VStack
    gap={roles.gap.card}
    role="status"
    aria-busy
    aria-label={t("app.read.loading", { what: t("accounts.models.what") })}
  >
    {shapes.map((id, i) => (
      <LineSkeleton key={id} role="body" index={i} />
    ))}
  </VStack>
);

function Names({ models }: { models: AccountModel[] }) {
  const [copied, setCopied] = useState("");
  const { copy, isCopied } = useClipboard({ announce: t("models.row.copied") });
  const press = async (name: string) => {
    if (await copy(name)) setCopied(name);
    else notify("error", t("logs.request.copyFailed"));
  };
  return (
    <List density="balanced" hasDividers xstyle={styles.list}>
      {models.map(({ id: name, excluded }) => (
        <ListItem
          key={name}
          label={
            <Text type="code" wordBreak="break-all" color={excluded ? "secondary" : "primary"}>
              {name}
            </Text>
          }
          endContent={
            <HStack gap={2} vAlign="center">
              {excluded && <StateText state="off">{t("models.row.excluded")}</StateText>}
              <RowAction
                label={t("models.row.copyId")}
                name={name}
                icon={isCopied && copied === name ? "check" : "copy"}
                onClick={() => void press(name)}
              />
            </HStack>
          }
        />
      ))}
    </List>
  );
}

function Models({ models }: { models: AccountModel[] }) {
  const [search, setSearch] = useState("");
  const shown = modelsShown(models, search);
  const excluded = models.filter((m) => m.excluded).length;
  const isNarrowed = !!search.trim();
  const placeholder = t("models.filter.search");
  const clear = () => setSearch("");
  return (
    <VStack gap={roles.gap.card}>
      <TextInput
        label={placeholder}
        isLabelHidden
        placeholder={placeholder}
        startIcon={icons.search}
        hasClear
        value={search}
        onChange={setSearch}
      />
      <HStack vAlign="center" minHeight={layout.rowControl}>
        {!isNarrowed && (
          <Text type={roles.textType.supporting} color="secondary" hasTabularNumbers>
            {t("accounts.models.count", { count: models.length - excluded, excluded })}
          </Text>
        )}
        <ResultCount count={isNarrowed ? shown.length : undefined} onClear={clear} />
      </HStack>
      {shown.length ? (
        <Names models={shown} />
      ) : (
        <NoMatch title={t("models.empty.noMatch")} onClear={clear} />
      )}
    </VStack>
  );
}

function Content({ row }: { row: Row }) {
  const { data, error, refetch } = useAccountModels(row);
  if (error)
    return (
      <ReadError error={error} what={t("accounts.models.what")} retry={() => void refetch()} />
    );
  if (!data) return <LoadingModels />;
  if (data.length) return <Models models={data} />;
  return (
    <Text>{row.account.disabled ? t("accounts.models.off") : t("accounts.models.empty")}</Text>
  );
}

export const ModelsDialog = ({ row, onClose }: { row: Row; onClose: () => void }) => (
  <FormDialog
    title={t("accounts.models.title", { name: row.name })}
    submitLabel={t("app.dialog.close")}
    busy={false}
    hasCancel={false}
    onSubmit={onClose}
    onClose={onClose}
  >
    <Content row={row} />
  </FormDialog>
);

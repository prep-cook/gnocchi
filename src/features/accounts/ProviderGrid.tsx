// Accounts: one card per provider, which opens that provider's own page.
import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { FileInput } from "@astryxdesign/core/FileInput";
import { Grid } from "@astryxdesign/core/Grid";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Heading } from "@astryxdesign/core/Text";
import { AddButton } from "../../app/AddButton.tsx";
import { useConnectAccount } from "../../app/connectEntry.ts";
import { PageFrame } from "../../app/PageFrame.tsx";
import type { useQuota } from "../../app/QuotaProvider.tsx";
import { useAccountRows } from "../../app/useAccountRows.ts";
import { useKeyEntries } from "../../app/useKeyEntries.ts";
import { icons } from "../../components/icons.ts";
import { providerName } from "../../components/keyFamilies.ts";
import { LineSkeleton } from "../../components/LineSkeleton.tsx";
import { useAvailable } from "../../app/useAvailable.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { StateText, Titled, type State } from "../../components/Titled.tsx";
import type { Row } from "../../lib/accountRows.ts";
import { routes } from "../../lib/api/routes.ts";
import { t } from "../../lib/i18n.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { cardsOf, type ProviderCard } from "./providers.ts";
import { accountsHref } from "./rows.ts";
import { useNow } from "./useNow.ts";
import { useWrites } from "./writes.tsx";

const styles = stylex.create({ hidden: { display: "none" } });

function stateOf(card: ProviderCard): { state: State; text: string } {
  const { total, ready, unknown, act, wait } = card;
  if (act) return { state: "attention", text: t("accounts.card.act", { count: act }) };
  if (wait) return { state: "waiting", text: t("accounts.card.wait", { count: wait }) };
  if (unknown) return { state: "info", text: t("accounts.card.unknown", { count: unknown }) };
  if (ready < total)
    return { state: "off", text: t("accounts.card.off", { count: total - ready }) };
  return { state: "ready", text: t("accounts.card.ready") };
}

function CardOf({ card }: { card: ProviderCard }) {
  const name = providerName(card.id);
  const count = t("accounts.card.count", { ready: card.ready, total: card.total });
  const { state, text } = stateOf(card);
  return (
    <ClickableCard
      label={t("accounts.card.label", { name, count, state: text })}
      href={accountsHref(card.id)}
      padding={roles.card.padding}
    >
      <VStack gap={2}>
        <Titled icon={providerIcon(card.id)}>
          <Heading level={roles.heading.inCard} accessibilityLevel={2}>
            {name}
          </Heading>
        </Titled>
        <Heading level={2} accessibilityLevel={3}>
          {count}
        </Heading>
        <StateText state={state}>{text}</StateText>
      </VStack>
    </ClickableCard>
  );
}

/** Six cards on their way, line for line as tall as the real ones. */
const LoadingCards = () =>
  Array.from({ length: 6 }, (_, i) => (
    <Card key={i} padding={roles.card.padding}>
      <VStack gap={2}>
        <LineSkeleton role="body" width={layout.cardSkeleton.name} index={i} />
        <LineSkeleton role="heading" width={layout.cardSkeleton.count} index={i} />
        <LineSkeleton role="supporting" width={layout.cardSkeleton.state} index={i} />
      </VStack>
    </Card>
  ));

/** Uploading credential files and checking every quota; the button turns while one of them runs. */
function ListMenu({ rows, quota }: { rows: Row[]; quota: ReturnType<typeof useQuota> }) {
  const isAvailable = useAvailable();
  const writes = useWrites(() => undefined);
  const input = useRef<HTMLInputElement>(null);
  const [isChecking, setChecking] = useState(false);
  const isUploading = writes.isBusy("upload");
  const upload = t("accounts.actions.upload");
  const check = t("accounts.actions.checkQuotas");
  const running = isUploading ? upload : isChecking ? check : "";
  const checkAll = async () => {
    setChecking(true);
    await quota.checkAll(rows.map((r) => r.account));
    setChecking(false);
  };
  return (
    <>
      {/* Beside the menu, not in it: closing the menu must not take the open file dialog's field. */}
      <VStack xstyle={styles.hidden}>
        <FileInput
          ref={input}
          label={upload}
          accept=".json,application/json"
          isMultiple
          value={[]}
          onChange={(files) => {
            const list = Array.isArray(files) ? files : files ? [files] : [];
            if (list.length) writes.upload(list);
          }}
        />
      </VStack>
      <MoreMenu
        label={t("app.list.moreActions")}
        alignment="end"
        icon={running ? <Spinner size="sm" aria-label={running} /> : undefined}
        items={[
          {
            label: upload,
            icon: icons.upload,
            isDisabled: isUploading || !isAvailable(routes.uploadCredentials),
            onClick: () => input.current?.click(),
          },
          {
            label: check,
            icon: icons.quota,
            isDisabled: isChecking || !rows.some((r) => quota.canCheck(r.account)),
            onClick: () => void checkAll(),
          },
        ]}
      />
      {writes.dialog}
    </>
  );
}

export function ProviderGrid() {
  const connect = useConnectAccount();
  const { credentials, quota, rows } = useAccountRows(useNow(false));
  const { config, entries, isPending } = useKeyEntries();
  const isLoading = credentials.isPending || isPending;
  const cards = cardsOf(rows, entries ?? []);
  return (
    <PageFrame
      title={t("app.nav.accounts")}
      actions={
        <>
          <ListMenu rows={rows} quota={quota} />
          <AddButton label={t("accounts.page.add")} onClick={() => connect()} />
        </>
      }
    >
      {[credentials, config].map(
        (read, i) =>
          read.isError && (
            <ReadError
              key={i}
              error={read.error}
              what={i ? t("providers.page.what") : t("accounts.page.what")}
              retry={() => void read.refetch()}
            />
          ),
      )}
      {!isLoading && !cards.length && credentials.data && entries ? (
        <EmptyState
          icon={<Icon icon={icons.accounts} size="lg" />}
          title={t("accounts.empty.title")}
          description={t("accounts.empty.description")}
          headingLevel={roles.heading.section}
        />
      ) : (
        <Grid
          columns={{ minWidth: layout.settingsColumnMin, max: 3, repeat: "fit" }}
          gap={4}
          aria-busy={isLoading}
          aria-label={
            isLoading ? t("app.read.loading", { what: t("accounts.page.what") }) : undefined
          }
          role={isLoading ? "status" : undefined}
        >
          {isLoading ? <LoadingCards /> : cards.map((c) => <CardOf key={c.id} card={c} />)}
        </Grid>
      )}
    </PageFrame>
  );
}

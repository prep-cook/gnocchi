// What the cells of a card's table draw: an account's or a key group's name, state, quota and the
// controls of its row.
import { createContext, use, type ReactElement } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Switch } from "@astryxdesign/core/Switch";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VisuallyHidden } from "@astryxdesign/core/VisuallyHidden";
import { AccountState } from "../../../components/AccountState.tsx";
import { Beside } from "../../../components/Beside.tsx";
import { quotaWhy } from "../../../components/QuotaWindow.tsx";
import {
  AccountMenu,
  AccountRowActions,
  askCooldownReset,
  rowButtonOf,
} from "../../../features/accounts";
import { GroupMenu, GroupRowActions, KeyState } from "../../../features/providers";
import { routes } from "../../../lib/api/routes.ts";
import { sum, verifyLink } from "../../../lib/credentials.ts";
import { icons } from "../../../components/icons.ts";
import { VerifyButton } from "../../../components/VerifyButton.tsx";
import { t } from "../../../lib/i18n.ts";
import { showOf, waitsOf } from "../../../lib/providerGroups.ts";
import { ago } from "../../../lib/time.ts";
import { canConnect } from "../../../lib/signInProviders.ts";
import { barVariant } from "../../../lib/triage.ts";
import { layout } from "../../../themes/site/layout.ts";
import { roles } from "../../../themes/site/roles.ts";
import { useConnectAccount } from "../../connectEntry.ts";
import { useAvailable } from "../../useAvailable.ts";
import type { DrawnItem } from "./useAccountsPage.ts";
import type { CardsPage } from "./useCardsPage.ts";

/** The page's clock. Only what says a time reads it, as a tick draws every reader again. */
export const Clock = createContext(0);

/** How a card is drawn at this width. */
export type Shape = {
  /** A phone, or cards as narrow as one. */
  isNarrow: boolean;
  /** The cards are too narrow for the requests and the word of the type. */
  isTight: boolean;
  /** Too narrow as well for the quota bar and for the state beside the name. */
  isCompact: boolean;
  /** A phone is selecting several, so its rows have checkboxes and no controls. */
  isPicking: boolean;
};

export type CellProps = { item: DrawnItem; page: CardsPage };

const isOff = (item: DrawnItem) =>
  item.row ? !!item.row.account.disabled : !!item.entry.group.disabled;
export const tone = (item: DrawnItem) => (isOff(item) ? "secondary" : "primary");

/** The name's link; beside a name that another account of the card has, what tells them apart. */
export function Name({ item }: { item: DrawnItem }) {
  const { apart } = item;
  const link = (
    <Link
      href={item.href}
      color={tone(item)}
      maxLines={1}
      data-open={item.open}
      data-row={item.id}
      aria-current={item.isOpen ? true : undefined}
    >
      {item.row ? item.row.name : item.entry.name}
    </Link>
  );
  if (!apart) return link;
  return (
    <Beside name={link}>
      <Quiet>{apart}</Quiet>
    </Beside>
  );
}

export function State({
  item,
  cooling,
}: {
  item: DrawnItem;
  cooling?: "whole" | "short" | "tooltip";
}) {
  const now = use(Clock);
  return item.row ? (
    <AccountState row={item.row} now={now} cooling={cooling} isInRow />
  ) : (
    <KeyState entry={item.entry} now={now} cooling={cooling} isInRow />
  );
}

const Quiet = ({ children }: { children: string }) => (
  <Text type={roles.textType.supporting} color="secondary" maxLines={1}>
    {children}
  </Text>
);

/**
 * In place of an empty bar, which looks as if the account had stopped. Where the number stands
 * alone, the row has two lines and the words go under it.
 */
function OnCredits({ isNarrow, tone }: { isNarrow: boolean; tone: "primary" | "secondary" }) {
  if (!isNarrow) return <Quiet>{t("accounts.credits.inUse")}</Quiet>;
  return (
    <VStack gap={1} hAlign="end">
      <Text hasTabularNumbers color={tone}>
        {t("accounts.table.percent", { left: 0 })}
      </Text>
      <Quiet>{t("accounts.credits.inUseShort")}</Quiet>
    </VStack>
  );
}

/**
 * What is left of the tightest quota; a phone shows the number alone. A key group has none, and shows
 * what it holds from where the bars start. Numbers kept past a refused sign-in are greyed, and say
 * how old they are.
 */
export function Left({ item, isNarrow }: { item: DrawnItem; isNarrow: boolean }) {
  if (!item.row) {
    if (isNarrow) return <VisuallyHidden>{t("accounts.table.noQuota")}</VisuallyHidden>;
    const { keys, group } = item.entry;
    return (
      <VStack hAlign="start">
        <Quiet>
          {t("accounts.table.holds", { keys: keys.length, models: group.models?.length ?? 0 })}
        </Quiet>
      </VStack>
    );
  }
  const { left, why, staleAt, onCredits } = item.row.view;
  if (onCredits) return <OnCredits isNarrow={isNarrow} tone={tone(item)} />;
  if (left === null) return <Quiet>{isNarrow ? t("accounts.table.none") : quotaWhy(why)}</Quiet>;
  const age = staleAt === null ? "" : t("accounts.table.asOf", { ago: ago(staleAt, use(Clock)) });
  const percent = (
    <Text hasTabularNumbers color={age ? "secondary" : tone(item)}>
      {t("accounts.table.percent", { left: Math.floor(left) })}
    </Text>
  );
  const dated = (cell: ReactElement) =>
    age ? (
      <Tooltip content={age} hasHoverIndication={false}>
        {cell}
      </Tooltip>
    ) : (
      cell
    );
  if (isNarrow && !age) return percent;
  if (isNarrow)
    return dated(
      <HStack hAlign="end">
        {percent}
        <VisuallyHidden>{age}</VisuallyHidden>
      </HStack>,
    );
  const name = t("accounts.table.leftOf", { name: item.row.name });
  return dated(
    <HStack gap={3} vAlign="center">
      <StackItem size="fill">
        <ProgressBar
          label={age ? `${name}, ${age}` : name}
          isLabelHidden
          value={left}
          variant={barVariant(100 - left)}
          isDisabled={!!age}
        />
      </StackItem>
      <VStack width={layout.columns.percent} hAlign="end">
        {percent}
      </VStack>
    </HStack>,
  );
}

export function Requests({ item }: { item: DrawnItem }) {
  const buckets = item.row ? item.row.buckets : item.entry.traffic;
  return (
    <Text hasTabularNumbers color={tone(item)}>
      {buckets
        ? t("accounts.table.count", { count: sum(buckets.total) })
        : t("accounts.table.none")}
    </Text>
  );
}

/** The one button a row asks for: an account's, or a key group's whose every key waits. */
export const buttonOf = (item: DrawnItem) => {
  if (item.row) return rowButtonOf(item.row);
  return showOf(item.entry) === "cooling" ? "cooldown" : null;
};

/** The reset that a row's button or link starts, with the question it asks first. */
function useReset({ item, page }: CellProps) {
  const isAvailable = useAvailable();
  const route = item.row ? routes.resetCooldown : routes.resetKeyCooldown;
  return {
    isDisabled: page.writes.busy || !isAvailable(route),
    ask: () => {
      if (item.row) askCooldownReset(page.propsOf(item.row));
      else page.propsOfGroup(item.entry).reset(waitsOf(item.entry));
    },
  };
}

/** What the row asks for, as a link on the line of its state. */
export function RowLink({ item, page }: CellProps) {
  const connect = useConnectAccount();
  const reset = useReset({ item, page });
  const button = buttonOf(item);
  if (!button) return null;
  const name = item.row ? item.row.name : item.entry.name;
  if (item.row && button === "verify") {
    const action = t("accounts.actions.verifyShort");
    return (
      <Link
        isStandalone
        type={roles.textType.supporting}
        label={t("app.row.action", { action, name })}
        href={verifyLink(item.row.account)}
        target="_blank"
        rel="noopener noreferrer"
      >
        {action}
      </Link>
    );
  }
  const isSignIn = button === "signIn";
  const action = isSignIn ? t("accounts.actions.signIn") : t("accounts.actions.resetCooldown");
  const provider = item.row?.provider;
  return (
    <Link
      isStandalone
      type={roles.textType.supporting}
      label={t("app.row.action", { action, name })}
      isDisabled={!isSignIn && reset.isDisabled}
      onClick={() =>
        isSignIn ? connect(provider && canConnect(provider) ? provider : undefined) : reset.ask()
      }
    >
      {action}
    </Link>
  );
}

/** A button only where the row asks for something to be done. */
export function RowButton({ item, page }: CellProps) {
  const connect = useConnectAccount();
  const reset = useReset({ item, page });
  const button = buttonOf(item);
  const provider = item.row?.provider;
  if (item.row && button === "verify")
    return <VerifyButton link={verifyLink(item.row.account)} isInRow />;
  if (button === "signIn")
    return (
      <Button
        label={t("accounts.actions.signIn")}
        icon={<Icon icon={icons.signIn} size="sm" />}
        size={roles.rowAction.size}
        onClick={() => connect(provider && canConnect(provider) ? provider : undefined)}
      />
    );
  if (button === "cooldown")
    return (
      <Button
        label={t("accounts.actions.resetCooldown")}
        icon={<Icon icon={icons.resetCooldown} size="sm" />}
        size={roles.rowAction.size}
        isLoading={page.writes.isBusy("cooldown", new Set([item.id]))}
        isDisabled={reset.isDisabled}
        onClick={reset.ask}
      />
    );
  return null;
}

/** An account's or a key group's switch. */
export function OnOff({ item, page }: CellProps) {
  const isAvailable = useAvailable();
  const { row, entry } = item;
  const only = new Set([item.id]);
  const id = entry?.group["@id"];
  const { writes, groups } = page;
  const isCannot = row ? !isAvailable(routes.batchCredentials) : groups.isBusy || !id;
  return (
    <Switch
      label={t("accounts.actions.use", { name: row ? row.name : entry.name })}
      isLabelHidden
      size="sm"
      value={!isOff(item)}
      isLoading={
        writes.isBusy("enable", only) ||
        writes.isBusy("disable", only) ||
        (!!id && groups.toggling === id)
      }
      isDisabled={writes.busy || isCannot}
      onChange={(on) => {
        if (row) writes.setStatus(page.rowsNow(), only, !on);
        else if (id) groups.press({ kind: "toggle", family: entry.family, id });
      }}
    />
  );
}

/** A row's actions in the open, or where the card has no room for them in its menu. */
export function RowMenu({ item, page, shape }: CellProps & { shape: Shape }) {
  const showDetails = () => {
    location.hash = item.href;
  };
  if (item.entry) {
    const group = page.propsOfGroup(item.entry);
    return shape.isNarrow ? (
      <GroupMenu {...group} showDetails={showDetails} />
    ) : (
      <GroupRowActions {...group} />
    );
  }
  const props = { ...page.propsOf(item.row), wait: item.wait };
  return shape.isNarrow ? (
    <AccountMenu {...props} showDetails={showDetails} />
  ) : (
    <AccountRowActions {...props} />
  );
}

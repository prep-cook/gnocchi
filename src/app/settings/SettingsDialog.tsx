// Every setting in one dialog, `?open=settings&section=` over any page, with `setting=` at one field
// of it: the sections and a search at the side, the open section's cards beside them, and on a phone
// the sections as tabs. Changes to the server collect until they are reviewed and saved; appearance
// applies at once.
import { useEffect, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Divider } from "@astryxdesign/core/Divider";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { useMediaQuery } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import {
  HStack,
  Layout,
  LayoutContent,
  LayoutFooter,
  LayoutHeader,
  StackItem,
  VStack,
} from "@astryxdesign/core/Layout";
import { SideNav, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { icons } from "../../components/icons.ts";
import { ReadError } from "../../components/ReadError.tsx";
import { SaveKey } from "../../components/SaveKey.tsx";
import {
  groupOf,
  isValid,
  JsonDialog,
  backupGroup,
  jsonGroups,
  missingFiles,
  ReviewDialog,
  settingId,
  settingsGroups,
  useSettingsDraft,
} from "../../features/config";
import { usePasskeyEntries } from "../../features/passkeys";
import { useAbout } from "../../features/system";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { layout } from "../../themes/site/layout.ts";
import { roles } from "../../themes/site/roles.ts";
import { useHashParams } from "../useHashRoute.ts";
import { useAppearance } from "./appearance.tsx";
import { findSettings, isSection, sectionIcons, sectionIds, sectionNav } from "./sections.ts";
import type { SectionId } from "./sections.ts";
import { row, SettingsCard, SettingsRow, type SettingsGroup } from "./SettingsRows.tsx";

const styles = stylex.create({
  sideNav: { flexShrink: 0 },
  section: { paddingBlock: "var(--spacing-2)" },
  // The heading above keeps most of the space over the first card.
  cards: { paddingBlockStart: "var(--spacing-2)" },
});

/** The open section, in the hash, and every section's settings. */
function useSettings() {
  const [params, setParams] = useHashParams();
  const [term, setTerm] = useState("");
  const isSearching = term.trim() !== "";
  const open: SectionId = isSection(params.section) ? params.section : "routing";
  const draft = useSettingsDraft(isSearching || open === "logs");
  const about = useAbout();
  const appearance = useAppearance();
  const passkeys = usePasskeyEntries(draft, isSearching || open === "access");
  const [management, keyLookup, passkeyCard] = settingsGroups("access", draft);
  const groups: Record<SectionId, SettingsGroup[]> = {
    routing: settingsGroups("routing", draft),
    access: [
      management,
      keyLookup,
      { ...passkeyCard, entries: [...passkeyCard.entries, ...passkeys] },
    ],
    network: settingsGroups("network", draft),
    requests: settingsGroups("requests", draft),
    logs: settingsGroups("logs", draft),
    advanced: [...jsonGroups((key) => setParams({ key }, "push")), backupGroup()],
    appearance,
    about,
  };
  return {
    ...{ draft, open, term, setTerm, isSearching },
    /** The setting the address names. */
    named: params.setting,
    shown: isSearching ? findSettings(groups, term, (id) => t(`app.section.${id}`)) : groups[open],
    select: (section: SectionId) => {
      setTerm("");
      setParams({ section, setting: undefined }, "push");
    },
  };
}

type Settings = ReturnType<typeof useSettings>;

/** The setting the address names takes the focus, which scrolls it into view, once it is there. */
function useNamedSetting({ named, draft }: Settings) {
  const isRead = draft.config.data !== undefined;
  useEffect(() => {
    if (!named) return;
    // After the dialog has put the focus on its own first control.
    const frame = requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(
          `[data-setting="${CSS.escape(named)}"] :is(input, button, [role=combobox])`,
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [named, isRead]);
}

const SettingsSearch = ({ settings }: { settings: Settings }) => (
  <TextInput
    label={t("app.settings.search")}
    isLabelHidden
    placeholder={t("app.settings.search")}
    size="sm"
    width="100%"
    hasClear
    startIcon={icons.search}
    value={settings.term}
    onChange={settings.setTerm}
  />
);

function Panel({ settings }: { settings: Settings }) {
  const { draft, open, shown, isSearching } = settings;
  const { config } = draft;
  const isServer = isSearching || sectionNav[0].items.includes(open);
  return (
    // Keyed so that another section starts at its top, and dropped changes leave the fields.
    <VStack key={`${isSearching ? "search" : open} ${draft.round}`} gap={4} xstyle={row.panel}>
      {isServer && config.isError && (
        <ReadError
          error={config.error}
          what={t("config.page.what")}
          retry={() => void config.refetch()}
        />
      )}
      {isSearching && !shown.length && (
        <EmptyState
          icon={<Icon icon={icons.search} size="lg" />}
          title={t("app.settings.noMatch")}
          headingLevel={roles.heading.card}
        />
      )}
      {shown.map((g) => (
        <SettingsCard key={g.title} title={g.title}>
          {g.entries.map(({ id, ...entry }) => (
            <SettingsRow key={id} id={id} {...entry} />
          ))}
        </SettingsCard>
      ))}
    </VStack>
  );
}

function SectionNav({ settings }: { settings: Settings }) {
  return (
    <SideNav
      aria-label={t("app.settings.sections")}
      xstyle={styles.sideNav}
      header={
        <HStack
          gap={2}
          vAlign="center"
          paddingInline={2}
          minHeight={layout.settingsDialog.headingRow}
        >
          <Heading level={roles.heading.inCard} accessibilityLevel={1}>
            {t("app.settings.title")}
          </Heading>
        </HStack>
      }
      topContent={<SettingsSearch settings={settings} />}
    >
      {sectionNav.map((n) => (
        <SideNavSection key={n.id} title={t(`app.sectionNav.${n.id}`)} xstyle={styles.section}>
          {n.items.map((id) => (
            <SideNavItem
              key={id}
              label={t(`app.section.${id}`)}
              // Drawn here: an icon SideNavItem draws itself is one step dimmer than its label.
              icon={<Icon icon={sectionIcons[id]} size="sm" color="primary" />}
              isSelected={!settings.isSearching && id === settings.open}
              onClick={() => settings.select(id)}
            />
          ))}
        </SideNavSection>
      ))}
    </SideNav>
  );
}

type FrameProps = { settings: Settings; footer: ReactNode; onOpenChange: (open: boolean) => void };

function WideFrame({ settings, footer, onOpenChange }: FrameProps) {
  const { isSearching, open } = settings;
  return (
    <Layout
      start={<SectionNav settings={settings} />}
      content={
        <Layout
          height="fill"
          padding={4}
          header={
            // The space under the heading stays while the cards scroll below it.
            <VStack paddingBlockEnd={4}>
              <DialogHeader
                title={isSearching ? t("app.settings.results") : t(`app.section.${open}`)}
                subtitle={isSearching ? undefined : t(`app.sectionHint.${open}`)}
                onOpenChange={onOpenChange}
                hasDivider={false}
              />
            </VStack>
          }
          content={
            <LayoutContent isScrollable padding={4} xstyle={styles.cards}>
              <Panel settings={settings} />
            </LayoutContent>
          }
          footer={footer}
        />
      }
    />
  );
}

/** A section's title and its description, over its cards. */
function SectionHeading({ settings }: { settings: Settings }) {
  const { isSearching, open } = settings;
  return (
    <VStack gap={0.5}>
      <Heading level={roles.heading.page} accessibilityLevel={2}>
        {isSearching ? t("app.settings.results") : t(`app.section.${open}`)}
      </Heading>
      {!isSearching && (
        <Text type={roles.textType.supporting} color="secondary">
          {t(`app.sectionHint.${open}`)}
        </Text>
      )}
    </VStack>
  );
}

/** The settings-dialog template's narrow shell: the dialog's name, search, tabs, then the section. */
function NarrowFrame({ settings, footer, onOpenChange }: FrameProps) {
  return (
    <Layout
      height="fill"
      padding={4}
      header={
        <LayoutHeader padding={0} hasDivider>
          <HStack gap={2} vAlign="center" paddingInline={4} paddingBlock={3}>
            <StackItem size="fill">
              <Heading level={roles.heading.inCard} accessibilityLevel={1}>
                {t("app.settings.title")}
              </Heading>
            </StackItem>
            <IconButton
              label={t("app.dialog.close")}
              variant={roles.rowAction.variant}
              size={roles.rowAction.size}
              icon={<Icon icon="close" size="sm" />}
              onClick={() => onOpenChange(false)}
            />
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={0}>
          <VStack gap={0} height="100%">
            <VStack paddingInline={4} paddingBlockStart={2}>
              <SettingsSearch settings={settings} />
            </VStack>
            <VStack paddingInline={4} paddingBlock={2}>
              <TabList
                aria-label={t("app.settings.sections")}
                size="sm"
                value={settings.isSearching ? "" : settings.open}
                onChange={(id) => isSection(id) && settings.select(id)}
              >
                {sectionIds.map((id) => (
                  <Tab
                    key={id}
                    value={id}
                    label={t(`app.section.${id}`)}
                    icon={<Icon icon={sectionIcons[id]} size="sm" />}
                  />
                ))}
              </TabList>
            </VStack>
            <Divider />
            <StackItem size="fill">
              <VStack gap={4} padding={4} isScrollable height="100%">
                <SectionHeading settings={settings} />
                <Panel settings={settings} />
              </VStack>
            </StackItem>
          </VStack>
        </LayoutContent>
      }
      footer={footer}
    />
  );
}

/** Lists the changes before they are written, or shows the one the server would not accept. */
function review(settings: Settings, onReview: () => void) {
  const { config, pending, values } = settings.draft;
  const wrong =
    pending.find((c) => !isValid(c.setting, c.after))?.setting ??
    (config.data && missingFiles(config.data, values)[0]);
  if (!wrong) return onReview();
  settings.select(groupOf(wrong));
  notify("error", t("config.save.invalid", { setting: t(`config.label.${settingId(wrong)}`) }));
}

/** Shown while there is something to save. */
function SaveFooter({ settings, onSave }: { settings: Settings; onSave: () => void }) {
  const { pending, action } = settings.draft;
  return (
    <LayoutFooter>
      <HStack gap={2} vAlign="center">
        <StackItem size="fill">
          <Text type={roles.textType.supporting} color="secondary" role="status">
            {t("config.save.pending", { count: pending.length })}
          </Text>
        </StackItem>
        <Button
          label={t("config.save.button")}
          variant="primary"
          isLoading={action.busy}
          onClick={onSave}
        />
      </HStack>
    </LayoutFooter>
  );
}

export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  const [isReviewing, setReviewing] = useState(false);
  const isNarrow = useMediaQuery(layout.settingsDialog.narrowViewport);
  const { draft } = settings;
  const { pending, action } = draft;
  const onOpenChange = (open: boolean) => !open && !action.busy && onClose();
  const save = () => review(settings, () => setReviewing(true));
  const Frame = isNarrow ? NarrowFrame : WideFrame;
  useNamedSetting(settings);
  return (
    <Dialog
      isOpen
      onOpenChange={onOpenChange}
      purpose="form"
      width={layout.settingsDialog.width}
      maxHeight={layout.settingsDialog.height}
      padding={0}
      aria-label={t("app.settings.title")}
    >
      {/* One height for every section: the panel scrolls, the frame does not grow. */}
      <VStack height={layout.settingsDialog.height}>
        <Frame
          settings={settings}
          onOpenChange={onOpenChange}
          footer={pending.length > 0 && <SaveFooter settings={settings} onSave={save} />}
        />
      </VStack>
      <SaveKey onSave={pending.length > 0 && !action.busy ? save : undefined} />
      <JsonDialog action={action} />
      {isReviewing && pending.length > 0 && (
        <ReviewDialog
          pending={pending}
          refusal={draft.refusal}
          busy={action.busy}
          onSave={() => void draft.save(pending).then((ok) => ok && setReviewing(false))}
          onDiscard={() => {
            setReviewing(false);
            draft.reset();
          }}
          onClose={() => setReviewing(false)}
        />
      )}
    </Dialog>
  );
}

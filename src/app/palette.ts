// What "Go to page" finds beside the pages, and what an item of it opens.
import type { SearchableItem } from "@astryxdesign/core/Typeahead";
import type { IconProps } from "@astryxdesign/core/Icon";
import { findFew } from "../lib/search.ts";

/**
 * `id` is what the item opens: an address (`#…`), or a dialog over the page shown (`?open=…`).
 * An account and a model are listed with the mark of their `provider`, the rest with an icon.
 */
export type PaletteItem = SearchableItem<{
  group: string;
  icon?: IconProps["icon"];
  provider?: string;
}>;

/** A setting, by the name the dialog gives it, and the section it stands in. */
export type SettingName = { id: string; section: string; title: string };
export type ModelName = { channel: string; id: string };

export const settingItems = (
  list: readonly SettingName[],
  search: string,
  group: string,
  icon?: IconProps["icon"],
) =>
  findFew(list, search, ({ title }) => [title]).map(({ id, section, title }): PaletteItem => ({
    id: `?${new URLSearchParams({ open: "settings", section, setting: id })}`,
    label: title,
    auxiliaryData: { group, icon },
  }));

export const modelItems = (list: readonly ModelName[], search: string, group: string) =>
  findFew(list, search, ({ id }) => [id]).map(({ channel, id }): PaletteItem => ({
    id: `#models?${new URLSearchParams({ model: `${channel}/${id}` })}`,
    label: id,
    auxiliaryData: { group, provider: channel },
  }));

/** The query a dialog's item adds to the page's; null for an item with an address of its own. */
export const dialogOf = (id: string) =>
  id.startsWith("?") ? Object.fromEntries(new URLSearchParams(id)) : null;

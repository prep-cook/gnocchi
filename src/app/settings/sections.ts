import {
  ArrowRightLeft,
  CodeXml,
  Info,
  Network,
  Palette,
  ScrollText,
  Shield,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import type { Group } from "../../features/config";
import type { SettingsEntry, SettingsGroup } from "./SettingsRows.tsx";

export type SectionId = Group | "advanced" | "appearance" | "about";

export const sectionIcons: Record<SectionId, LucideIcon> = {
  routing: Waypoints,
  access: Shield,
  network: Network,
  requests: ArrowRightLeft,
  logs: ScrollText,
  advanced: CodeXml,
  appearance: Palette,
  about: Info,
};

/** The sections under the heading that says what they change. */
export const sectionNav: readonly { id: "server" | "browser" | "help"; items: SectionId[] }[] = [
  { id: "server", items: ["routing", "access", "network", "requests", "logs", "advanced"] },
  { id: "browser", items: ["appearance"] },
  { id: "help", items: ["about"] },
];

export const sectionIds = sectionNav.flatMap((n) => n.items);

export const isSection = (value: string | undefined): value is SectionId =>
  sectionIds.some((id) => id === value);

/**
 * The settings whose name or explanation contains `term`, on one card per section, which `titleOf`
 * names.
 */
export function findSettings(
  groups: Record<SectionId, readonly SettingsGroup[]>,
  term: string,
  titleOf: (id: SectionId) => string,
): SettingsGroup[] {
  const text = term.trim().toLowerCase();
  const matches = (e: SettingsEntry) => `${e.title}\n${e.hint ?? ""}`.toLowerCase().includes(text);
  return sectionIds.flatMap((id) => {
    const entries = groups[id].flatMap((g) => g.entries).filter(matches);
    return entries.length ? [{ title: titleOf(id), entries }] : [];
  });
}

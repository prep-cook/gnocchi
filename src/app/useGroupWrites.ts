import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { serverKeys, useConfig, useConfigChanges, useConfigWrite } from "./serverQueries.ts";
import type { Action } from "./useAction.ts";
import { t } from "../lib/i18n.ts";
import { ConfigChangedError, type Config } from "../lib/api/config.ts";
import { absent, storedValue } from "../lib/configPath.ts";
import { groupsOf, storedGroups, type Family, type Group } from "../lib/providerGroups.ts";

/** A press on a group's menu addresses its persisted identity, never its list position. */
export type GroupAction = { kind: "toggle" | "edit" | "delete"; family: Family; id: Group["@id"] };

/**
 * What the edit form or the delete confirmation showed when it opened: the group's persisted
 * identity and the config it was read from. The dialog writes against this and nothing later, so a
 * page that moved on underneath it makes the write refuse, never hit another group or key.
 */
type Snapshot = { family: Family; id: string; config: Config };

const groupsIn = ({ config, family }: Pick<Snapshot, "config" | "family">) =>
  groupsOf(storedGroups(config, family));

const refusedEdit = (error: unknown) =>
  error instanceof ConfigChangedError
    ? new Error(t("providers.edit.changed"), { cause: error })
    : error;

/** Writes `next` over the family's list, only while the group is the one of the snapshot. */
function useReplace(action: Action) {
  const apply = useConfigChanges(action);
  return (
    { family, id, config }: Snapshot,
    next: Group[],
    success: string,
    reworded?: (error: unknown) => unknown,
  ) => {
    const path = `api-keys/${family}`;
    const provider = { id, shown: config["@revision"] };
    return apply(
      () => [{ path, before: storedValue(config, path), next, unset: absent, provider }],
      success,
      reworded,
    );
  };
}

/** Adds a group at the end of its family's list; without `success` the caller says it was added. */
export function useAddGroup(action: Action) {
  const write = useConfigWrite(action);
  const config = useConfig().data;
  return (family: Family, group: Group, success?: string) =>
    write(`api-keys/${family}`, [...(config ? groupsIn({ config, family }) : []), group], success);
}

/**
 * The page's group writes replace `api-keys/<family>` with a server-checked precondition,
 * retaining each existing group's and nested key's `@id`.
 * `focusAfter` moves focus somewhere that still exists once the control that had it is gone. A
 * press while a write is pending is rejected before it touches any state.
 */
export function useGroupWrites(
  action: Action,
  nameOf: (family: Family, index: number) => string,
  focusAfter: () => void,
) {
  const write = useConfigWrite(action);
  const replace = useReplace(action);
  const add = useAddGroup(action);
  const config = useConfig().data;
  const queryClient = useQueryClient();
  const [deleting, setDeleting] = useState<(Snapshot & { name: string }) | null>(null);
  const [editing, setEditing] = useState<Snapshot | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  const toggle = async (family: Family, id: string, current: Group[]) => {
    const group = current.find((g) => g["@id"] === id);
    if (!group) return;
    const disabled = !group.disabled;
    setToggling(id);
    await write(
      `api-keys/${family}`,
      current.map((g) => (g["@id"] === id ? { ...g, disabled } : g)),
      disabled ? t("providers.toggle.disabled") : t("providers.toggle.enabled"),
    );
    setToggling(null);
  };

  /** Rewrites the open group; a failed save leaves the form on what the server holds now. */
  const edit = async (from: Snapshot, change: (group: Group) => Group) => {
    const next = groupsIn(from).map((g) => (g["@id"] === from.id ? change(g) : g));
    const ok = await replace(from, next, t("providers.edit.saved"), refusedEdit);
    const latest = queryClient.getQueryData<Config>(serverKeys.config);
    if (!ok && latest) setEditing((open) => open && { ...open, config: latest });
    return ok;
  };

  return {
    /** The group whose form is open, as its save compares it. */
    editing: editing && {
      ...editing,
      group: groupsIn(editing).find((g) => g["@id"] === editing.id),
      save: (change: (group: Group) => Group) => edit(editing, change),
    },
    closeEdit: () => setEditing(null),
    /** The persisted group ID whose toggle is being written. */
    toggling: action.busy ? toggling : null,
    /** The name the open confirmation captured, null while it is closed. */
    deleting: deleting?.name ?? null,
    add: (family: Family, group: Group) => add(family, group, t("providers.add.added")),
    press: ({ kind, family, id }: GroupAction) => {
      if (action.busy || !config || !id) return;
      const groups = groupsIn({ config, family });
      const index = groups.findIndex((g) => g["@id"] === id);
      if (index < 0) return;
      if (kind === "delete") setDeleting({ family, id, config, name: nameOf(family, index) });
      else if (kind === "edit") setEditing({ family, id, config });
      else void toggle(family, id, groups);
    },
    cancelDelete: () => setDeleting(null),
    confirmDelete: async () => {
      if (!deleting || action.busy) return;
      const next = groupsIn(deleting).filter((g) => g["@id"] !== deleting.id);
      const ok = await replace(deleting, next, t("providers.delete.deleted"));
      if (ok) focusAfter();
      setDeleting(null);
      return ok;
    },
  };
}

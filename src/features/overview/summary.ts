import type { Entry } from "../../lib/providerGroups.ts";

/** Whether the server has nothing to serve with: no account file and no provider key group. */
export const isUnused = (files: unknown[], entries: Entry[]) => !files.length && !entries.length;

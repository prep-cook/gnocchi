// "Undo" on the toast of a saved rule or setting: the configuration goes back to the revision the
// save was made over, unless something changed since or the save touched a secret.
import { ApiError } from "../lib/api/client.ts";
import { restoreRevision, type ConfigChange, type ConfigWrite } from "../lib/api/config.ts";
import { equal } from "../lib/compare.ts";
import { absent } from "../lib/configPath.ts";
import { t } from "../lib/i18n.ts";
import { notify, type NoticeAction } from "../lib/notify.ts";
import { failureNotice } from "./useAction.ts";

/** The names whose values the server hides, and so never brings back from its history. */
const SECRET_FIELDS = new Set([
  "api-key",
  "key",
  "secret-key",
  "github-token",
  "credential",
  "username",
  "password",
  "token",
  "access-token",
  "refresh-token",
  "client-secret",
  "authorization",
  "cookie",
  "relay-keys",
]);
/** Every value under these is hidden, whatever its name. */
const HEADERS = new Set(["headers", "header-defaults"]);

/** An address that carries a password or a query, which the server hides as a whole. */
function isCredentialUrl(text: string) {
  if (text.includes("@") && text.includes(":")) return true;
  if (!URL.canParse(text)) return false;
  const { username, password, search, hash } = new URL(text);
  return !!(username || password || search || hash);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Whether `value`, stored under `field`, is or holds something the server hides. */
function holdsSecret(value: unknown, field: string, inHeaders: boolean): boolean {
  if (value === absent || value === undefined || value === null || value === "") return false;
  if (inHeaders || SECRET_FIELDS.has(field) || value === "$secret") return true;
  if (typeof value === "string") return isCredentialUrl(value);
  if (Array.isArray(value)) return value.some((item) => holdsSecret(item, field, inHeaders));
  if (!isObject(value)) return false;
  return Object.entries(value).some(([name, child]) =>
    holdsSecret(child, name, HEADERS.has(field)),
  );
}

/** Whether what differs between the two is secret; an unchanged secret beside it does not count. */
function differsInSecret(a: unknown, b: unknown, field: string, inHeaders: boolean): boolean {
  if (equal(a, b)) return false;
  const under = inHeaders || HEADERS.has(field);
  if (isObject(a) && isObject(b))
    return Object.keys({ ...a, ...b }).some((name) =>
      differsInSecret(a[name], b[name], name, under),
    );
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length === b.length)
      return a.some((item, i) => differsInSecret(item, b[i], field, inHeaders));
    const only = (from: unknown[], other: unknown[]) =>
      from.filter((item) => !other.some((o) => equal(item, o)));
    return [...only(a, b), ...only(b, a)].some((item) => holdsSecret(item, field, inHeaders));
  }
  return holdsSecret(a, field, inHeaders) || holdsSecret(b, field, inHeaders);
}

export const changesSecret = (changes: readonly ConfigChange[]) =>
  changes.some(({ path, before, next }) => {
    const parts = path.split("/");
    const inHeaders = parts.slice(0, -1).some((part) => HEADERS.has(part));
    return differsInSecret(before, next, parts[parts.length - 1], inHeaders);
  });

/** `restored` hears of the revision that the restore stored. */
type Restored = (revision: number) => void;

async function undo(
  { before, revision }: ConfigWrite,
  reread: () => Promise<unknown>,
  restored?: Restored,
) {
  try {
    const receipt = await restoreRevision(before, revision);
    restored?.(receipt.revision);
    notify("success", t("app.undo.done"));
  } catch (error) {
    if (error instanceof ApiError && error.status === 412) notify("error", t("app.undo.changed"));
    else {
      const notice = failureNotice(error);
      if (notice) notify(notice.level, notice.message);
    }
  } finally {
    await reread();
  }
}

/**
 * What the success toast of a save offers: "Undo", when restoring the revision before it brings all
 * of it back. None when the save changed a secret, or when the server says it would refuse the
 * restore (a dry run), as it does where an address beside a stored secret would move.
 */
export async function undoOffer(
  receipt: ConfigWrite,
  changes: readonly ConfigChange[],
  reread: () => Promise<unknown>,
  restored?: Restored,
): Promise<NoticeAction | undefined> {
  const { written, before, revision } = receipt;
  if (!written || before < 1 || changesSecret(changes)) return undefined;
  const isPossible = await restoreRevision(before, revision, true).then(
    () => true,
    () => false,
  );
  return isPossible
    ? { label: t("app.undo.label"), run: () => void undo(receipt, reread, restored) }
    : undefined;
}

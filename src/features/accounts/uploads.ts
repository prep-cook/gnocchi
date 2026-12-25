// Checks an account file before it is sent. The server takes one without a `type` and lists it as an
// account of the provider "unknown", which can never serve.
import { t } from "../../lib/i18n.ts";

/** Why the server could not use the file, or null when it names its provider. */
function problemOf(content: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return t("accounts.upload.notJson");
  }
  const accounts = Array.isArray(parsed) ? parsed : [parsed];
  const isTyped = (account: unknown) =>
    !!account &&
    typeof account === "object" &&
    "type" in account &&
    typeof account.type === "string" &&
    !!account.type.trim();
  return accounts.length && accounts.every(isTyped) ? null : t("accounts.upload.noType");
}

/** Splits the chosen files into those to send and those refused here, each with its reason. */
export async function checkUploads(files: readonly File[]) {
  const accepted: File[] = [];
  const refused: { name: string; why: string }[] = [];
  for (const file of files) {
    const why = problemOf(await file.text());
    if (why) refused.push({ name: file.name, why });
    else accepted.push(file);
  }
  return { accepted, refused };
}

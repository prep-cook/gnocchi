import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { t } from "../lib/i18n.ts";
import { roles } from "../themes/site/roles.ts";
import { icons } from "./icons.ts";

/** The provider's page to verify an account on; in a row the word alone, beside the state. */
export function VerifyButton({
  link,
  isPrimary = false,
  isInRow = false,
}: {
  link: string | undefined;
  isPrimary?: boolean;
  isInRow?: boolean;
}) {
  return (
    <Button
      label={isInRow ? t("accounts.actions.verifyShort") : t("accounts.actions.verify")}
      icon={<Icon icon={icons.external} size="sm" />}
      variant={isPrimary ? "primary" : "secondary"}
      size={isInRow ? roles.rowAction.size : undefined}
      href={link}
      target="_blank"
      rel="noopener noreferrer"
    />
  );
}

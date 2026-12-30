import type { FormEvent } from "react";
import { VStack } from "@astryxdesign/core/Layout";
import { KeyField } from "../../components/KeyField.tsx";
import { SavedUsername } from "../../components/SavedUsername.tsx";
import { t } from "../../lib/i18n.ts";
import type { useKeyAgain } from "./useKeyAgain.ts";

type Props = {
  field: ReturnType<typeof useKeyAgain>["field"];
  submit: () => void;
  hasAutoFocus?: boolean;
};

/**
 * The management key typed again. It is a sign-in form of its own: a password manager then fills
 * the saved key, and the user name that comes with it goes to the form's hidden field instead of
 * the text field above.
 */
export function KeyAgainField({ field, submit, hasAutoFocus }: Props) {
  return (
    <VStack as="form" onSubmit={(event: FormEvent) => event.preventDefault()}>
      <SavedUsername />
      <KeyField
        {...field}
        label={t("app.signIn.managementKey")}
        kind="again"
        submit={submit}
        hasAutoFocus={hasAutoFocus}
      />
    </VStack>
  );
}

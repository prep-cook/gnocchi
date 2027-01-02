import { useCallback, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Eye } from "lucide-react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { InputGroup, type InputGroupProps } from "@astryxdesign/core/InputGroup";
import { TextInput } from "@astryxdesign/core/TextInput";
import { t } from "../lib/i18n.ts";

/**
 * Enter that commits an IME conversion (isComposing, or keyCode 229 from older Safari) must not
 * submit the sign-in form; Astryx's onEnter makes the same check.
 */
function holdComposingEnter(event: KeyboardEvent<HTMLInputElement>) {
  const native = event.nativeEvent;
  if (event.key === "Enter" && (native.isComposing || native.keyCode === 229))
    event.preventDefault();
}

type KeyFieldProps = {
  label: string;
  secret: string;
  onChange: (value: string) => void;
  failure: string;
  /** Runs on Enter; the sign-in field's Enter submits its form instead. */
  submit?: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  /**
   * The management key being typed to sign in, or typed again to confirm a change, both inside a
   * form a password manager can fill; or a key or another service's password typed in a dialog,
   * which none is asked to save.
   */
  kind: "sign-in" | "again" | "new" | "password";
  description?: string;
  isDisabled?: boolean;
  /** The input's name attribute, for a password manager. */
  htmlName?: string;
  /** While what was typed is being checked: it stays as sent, and keeps the focus. */
  isReadOnly?: boolean;
  /** Off when the field is not the dialog's first, so focus lands on the first one. */
  hasAutoFocus?: boolean;
  /** `lg` on the sign-in card, whose button is as tall. */
  size?: InputGroupProps["size"];
  /** A button after the show/hide one, joined to the field. */
  action?: ReactNode;
};

function toggleName(kind: KeyFieldProps["kind"], shown: boolean) {
  if (kind === "password") return shown ? t("app.proxy.hidePassword") : t("app.proxy.showPassword");
  return shown ? t("app.signIn.hideKey") : t("app.signIn.showKey");
}

/** A secret field with a show/hide button and its error; the sign-in card and the add dialogs use it. */
export function KeyField({
  label,
  secret,
  onChange,
  failure,
  submit,
  inputRef,
  kind,
  description,
  isDisabled,
  htmlName,
  isReadOnly,
  hasAutoFocus = true,
  size = "md",
  action,
}: KeyFieldProps) {
  const [shown, setShown] = useState(false);
  const toggle = toggleName(kind, shown);
  // The browser's own: each showing of the library's, a layer over the page, counts against the
  // page in a password manager whose menu is open at the field (DESIGN.md).
  const nativeTooltip = { title: toggle };
  const signIn = kind === "sign-in";
  // A password manager saves a password field only: the key is hidden again before the form's own
  // submit handler runs (a listener on the form fires before React's, which sits on the root).
  const attach = useCallback(
    (node: HTMLInputElement) => {
      if (inputRef) inputRef.current = node;
      const form = signIn ? node.form : null;
      const hide = () => flushSync(() => setShown(false));
      form?.addEventListener("submit", hide);
      return () => {
        form?.removeEventListener("submit", hide);
        if (inputRef) inputRef.current = null;
      };
    },
    [inputRef, signIn],
  );
  return (
    <InputGroup
      label={label}
      description={description}
      isOptional={kind === "password"}
      isDisabled={isDisabled}
      size={size}
      status={failure ? { type: "error", message: failure } : undefined}
    >
      {/* The group's label names the input; a label of its own would be read after it. */}
      <TextInput
        ref={attach}
        label=""
        isLabelHidden
        type={shown ? "text" : "password"}
        value={secret}
        onChange={onChange}
        htmlName={htmlName}
        isReadOnly={isReadOnly}
        isDisabled={isDisabled}
        onEnter={signIn ? undefined : submit}
        onKeyDown={signIn ? holdComposingEnter : undefined}
        hasAutoFocus={hasAutoFocus}
        autoComplete={signIn || kind === "again" ? "current-password" : "off"}
        autoCapitalize="off"
        hasAutoCorrect={false}
        hasSpellCheck={false}
        enterKeyHint={signIn ? "go" : "done"}
      />
      <Button
        // Two fields of one dialog have the same button, so its name says which field.
        label={t("app.row.action", { action: toggle, name: label })}
        {...nativeTooltip}
        isIconOnly
        variant="secondary"
        isDisabled={isDisabled}
        icon={<Icon icon={shown ? "eyeSlash" : Eye} />}
        onClick={() => setShown((s) => !s)}
      />
      {action}
    </InputGroup>
  );
}

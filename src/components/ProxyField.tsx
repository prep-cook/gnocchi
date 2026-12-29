// A proxy as three fields: its address, and the user name and the password that go with it.
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { VStack } from "@astryxdesign/core/Layout";
import { TextInput } from "@astryxdesign/core/TextInput";
import { t } from "../lib/i18n.ts";
import {
  MASK,
  isMaskedProxy,
  isPasted,
  isUnreadable,
  joinProxy,
  noProxy,
  proxyProblem,
  splitProxy,
  takesLogin,
  type ProxyFields,
} from "../lib/proxyAddress.ts";
import { KeyField } from "./KeyField.tsx";

type Props = {
  fields: ProxyFields;
  /** The stored proxy, as the server shows it. */
  was: ProxyFields;
  onChange: (fields: ProxyFields) => void;
  /** What to enter, where nothing beside the fields says it. */
  hint?: string;
  /** The stored password has to be typed again even for the same proxy. */
  isMoved?: boolean;
  /** Names an address that cannot be used; a form that checks on Save sets it then. */
  isChecked: boolean;
  /** Why the server did not take the proxy. */
  refusal?: string;
  submit?: () => void;
};

type AddressProps = Omit<Props, "isMoved" | "isChecked" | "refusal"> & { error?: string };

function AddressField({ fields, was, onChange, hint, error, submit }: AddressProps) {
  const isHidden = isUnreadable(was);
  const shown = isUnreadable(fields) ? "" : fields.address;
  const isRemoved = isHidden && fields.address === "";
  const kept = isRemoved ? t("accounts.own.removed") : t("app.proxy.unreadable");
  /** Takes the login out of an address into its own fields. */
  const split = (address: string) => {
    const parts = splitProxy(address);
    onChange(parts.user || parts.password ? parts : { ...fields, address });
  };
  const change = (next: string) => {
    // Emptied again, a hidden proxy stays: only the box below removes it.
    if (isHidden && !next.trim()) return onChange(was);
    // A login typed by hand is not whole before the field is left.
    if (isPasted(shown, next)) return split(next);
    onChange({ ...fields, address: next });
  };
  return (
    <VStack gap={2}>
      <TextInput
        label={t("app.proxy.address")}
        description={hint}
        placeholder={isHidden ? kept : undefined}
        value={shown}
        onChange={change}
        onBlur={() => shown && split(shown)}
        onEnter={submit}
        autoComplete="off"
        hasSpellCheck={false}
        status={error ? { type: "error", message: error } : undefined}
      />
      {isHidden && (
        <CheckboxInput
          label={t("app.proxy.remove")}
          value={isRemoved}
          onChange={(remove) => onChange(remove ? noProxy : was)}
        />
      )}
    </VStack>
  );
}

export function ProxyField({ isMoved, isChecked, refusal, ...props }: Props) {
  const { fields, was, onChange, submit } = props;
  const problem = proxyProblem(fields, was, isMoved);
  const invalid = isChecked && problem === "address" ? t("config.row.proxy") : undefined;
  const isOff = !takesLogin(fields);
  const isKept = !isOff && isMaskedProxy(joinProxy(fields, was));
  const isAsked = problem === "password";
  const again = isMoved ? t("providers.edit.hiddenResend") : t("app.proxy.again");
  const typed = isOff || fields.password === MASK ? "" : fields.password;
  return (
    <>
      <AddressField {...props} error={refusal ?? invalid} />
      <TextInput
        label={t("app.proxy.user")}
        isOptional
        isDisabled={isOff}
        value={isOff ? "" : fields.user}
        onChange={(user) => onChange({ ...fields, user })}
        onEnter={submit}
        autoComplete="off"
        hasSpellCheck={false}
      />
      <KeyField
        label={t("app.proxy.password")}
        description={isKept && !isAsked ? t("app.proxy.stored") : undefined}
        kind="password"
        hasAutoFocus={false}
        isDisabled={isOff}
        secret={typed}
        failure={isAsked ? again : ""}
        // Emptied again, the stored password stays.
        onChange={(next) =>
          onChange({ ...fields, password: next || (was.password === MASK ? MASK : "") })
        }
        submit={submit}
      />
    </>
  );
}

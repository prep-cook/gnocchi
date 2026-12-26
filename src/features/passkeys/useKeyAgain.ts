import { useRef, useState } from "react";
import { t } from "../../lib/i18n.ts";
import { WrongKeyError } from "../../lib/passkeyWrites.ts";

/**
 * The management key typed again for one write. It lives in this state only and goes with the
 * dialog; `field` is what KeyField takes.
 */
export function useKeyAgain() {
  const [secret, setSecret] = useState("");
  const [failure, setFailure] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const refuse = (message: string) => {
    setFailure(message);
    inputRef.current?.focus();
  };
  const onChange = (value: string) => {
    setSecret(value);
    setFailure("");
  };
  /** True with a key typed; without one the field says so. */
  const isTyped = () => {
    if (!secret) refuse(t("app.signIn.keyRequired"));
    return secret !== "";
  };
  /** Runs `work` with the key; a wrong key is said at the field, any other failure is thrown on. */
  const withKey = async (work: (key: string) => Promise<void>) => {
    try {
      await work(secret);
    } catch (e) {
      if (!(e instanceof WrongKeyError)) throw e;
      refuse(e.message);
    }
  };
  return { secret, isTyped, withKey, field: { secret, failure, inputRef, onChange } };
}

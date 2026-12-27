// A client key's own quota, looked up on the sign-in page. The key and the answer live in this
// view alone and are gone with it.
import { useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { useAnnounce } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Heading, Text } from "@astryxdesign/core/Text";
import { KeyField } from "../components/KeyField.tsx";
import { providerIcon } from "../components/ProviderIcon.tsx";
import { StateText } from "../components/Titled.tsx";
import { lookUpKey, type KeyUsage } from "../lib/api/keyUsage.ts";
import { t } from "../lib/i18n.ts";
import { roles } from "../themes/site/roles.ts";
import { lookupFailure, spokenResult, usageView } from "./keyLookupWords.ts";
import { useAbort } from "./useAbort.ts";

const Note = ({ children }: { children: string }) => (
  <Text type="supporting" color="secondary" hasTabularNumbers>
    {children}
  </Text>
);
const Left = ({ label, left, note }: { label: string; left: number; note: string }) => (
  <VStack gap={1}>
    <ProgressBar
      label={label}
      value={left}
      hasValueLabel
      variant={left <= 10 ? "warning" : "accent"}
    />
    {note && <Note>{note}</Note>}
  </VStack>
);
const Row = ({ label, value }: { label: string; value: string }) => (
  <HStack gap={4} hAlign="between">
    <Text color="secondary">{label}</Text>
    <Text hasTabularNumbers>{value}</Text>
  </HStack>
);

type Answer = { usage: KeyUsage; at: number };

/** The typed key and what the server said to it: one request at a time. */
function useLookup() {
  const [secret, setSecret] = useState("");
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // The ref blocks a second submit before the busy state renders.
  const pending = useRef(false);
  const { start } = useAbort();
  const announce = useAnnounce();

  const refuse = (message: string) => {
    setFailure(message);
    input.current?.focus();
  };
  const submit = async () => {
    if (pending.current) return;
    const key = secret.trim();
    if (!key) return refuse(t("app.keyLookup.keyRequired"));
    pending.current = true;
    const signal = start();
    setBusy(true);
    setFailure("");
    try {
      const usage = await lookUpKey(key, signal);
      const at = Date.now();
      setSecret("");
      setAnswer({ usage, at });
      announce(spokenResult(usage, at));
    } catch (error) {
      if (signal.aborted) return;
      refuse(lookupFailure(error));
    }
    pending.current = false;
    setBusy(false);
  };
  const type = (value: string) => {
    setSecret(value);
    setFailure("");
  };
  const again = () => setAnswer(null);
  return { secret, type, answer, again, failure, busy, input, submit };
}

function LookupForm({ lookup }: { lookup: ReturnType<typeof useLookup> }) {
  const submit = () => void lookup.submit();
  return (
    <>
      <VStack gap={2} hAlign="center">
        <Heading level={roles.heading.section} accessibilityLevel={1}>
          {t("app.keyLookup.heading")}
        </Heading>
        <Note>{t("app.keyLookup.intro")}</Note>
      </VStack>
      <KeyField
        label={t("app.keyLookup.key")}
        kind="new"
        size="lg"
        secret={lookup.secret}
        onChange={lookup.type}
        failure={lookup.failure}
        isReadOnly={lookup.busy}
        submit={submit}
        inputRef={lookup.input}
      />
      <Button
        label={t("app.keyLookup.submit")}
        variant="primary"
        size="lg"
        width="100%"
        isLoading={lookup.busy}
        onClick={submit}
      />
    </>
  );
}

type Accounts = NonNullable<ReturnType<typeof usageView>["accounts"]>;

function AccountQuota({ accounts }: { accounts: Accounts }) {
  return (
    <>
      <Divider />
      <VStack gap={1}>
        <Heading level={roles.heading.inCard} accessibilityLevel={2}>
          {t("app.keyLookup.accounts")}
        </Heading>
        <Note>{accounts.note}</Note>
      </VStack>
      {accounts.providers.map(({ id, name, windows }) => (
        <VStack key={id} gap={3}>
          <HStack gap={2} vAlign="center">
            <Icon icon={providerIcon(id)} size="sm" />
            <Text weight="semibold">{name}</Text>
          </HStack>
          {windows.map(({ seconds, label, left, note }) => (
            <Left key={seconds} label={label} left={left} note={note} />
          ))}
        </VStack>
      ))}
      <Divider />
    </>
  );
}

function LookupResult({ answer, onAgain }: { answer: Answer; onAgain: () => void }) {
  const { state, limit, expiry, accounts } = usageView(answer.usage, answer.at);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const title = heading.current;
    if (!title) return;
    title.tabIndex = -1;
    // A heading is a reading position, not a control: no focus ring around it.
    title.focus({ focusVisible: false });
  }, []);
  return (
    <>
      <VStack gap={2} hAlign="center">
        <Heading ref={heading} level={roles.heading.section} accessibilityLevel={1}>
          {t("app.keyLookup.result")}
        </Heading>
        {state && <StateText state={state.look}>{state.word()}</StateText>}
      </VStack>
      {limit ? (
        <Left label={t("app.keyLookup.tokensLeft")} left={limit.left} note={limit.note} />
      ) : (
        <Note>{t("app.keyLookup.noLimit")}</Note>
      )}
      <VStack gap={2}>
        {limit && <Row label={t("app.keyLookup.reset")} value={limit.reset} />}
        <Row label={t("app.keyLookup.expiry")} value={expiry} />
      </VStack>
      {accounts && <AccountQuota accounts={accounts} />}
      <Button
        label={t("app.keyLookup.again")}
        variant="secondary"
        size="lg"
        width="100%"
        onClick={onAgain}
      />
    </>
  );
}

export function KeyLookup({ onBack }: { onBack: () => void }) {
  const lookup = useLookup();
  return (
    <VStack gap={4}>
      {lookup.answer ? (
        <LookupResult answer={lookup.answer} onAgain={lookup.again} />
      ) : (
        <LookupForm lookup={lookup} />
      )}
      <Button
        label={t("app.keyLookup.back")}
        variant="ghost"
        size="lg"
        width="100%"
        onClick={onBack}
      />
    </VStack>
  );
}

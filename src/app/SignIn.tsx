import { useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { Divider } from "@astryxdesign/core/Divider";
import { Icon } from "@astryxdesign/core/Icon";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Heading, Text } from "@astryxdesign/core/Text";
import { icons } from "../components/icons.ts";
import { KeyField } from "../components/KeyField.tsx";
import { StateText } from "../components/Titled.tsx";
import { healthz } from "../lib/api/system.ts";
import { t } from "../lib/i18n.ts";
import { isCancelled } from "../lib/passkeyErrors.ts";
import { layout } from "../themes/site/layout.ts";
import { roles } from "../themes/site/roles.ts";
import { BrandLogo } from "./Brand.tsx";
import { PageLoadError, preloadSignedIn } from "./chunks.ts";
import { PreferenceMenus } from "./PreferenceMenus.tsx";
import { useSession } from "./Session.tsx";
import { useAbort } from "./useAbort.ts";
import { useDocumentTitle } from "./useDocumentTitle.ts";

/** Icon, host and whether GET /healthz answers; checked again every 10 s while the tab is shown. */
function ServerReachability() {
  const health = useQuery({
    queryKey: ["sign-in", "healthz"],
    queryFn: ({ signal }) => healthz(signal),
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    // Otherwise the query waits while the browser is offline, and the last answer stays on screen.
    networkMode: "always",
  });
  const host = location.host;
  const [state, label] =
    health.data === undefined
      ? (["waiting", t("app.signIn.checking", { host })] as const)
      : health.data
        ? (["ready", t("app.signIn.reachable", { host })] as const)
        : (["attention", t("app.signIn.unreachable", { host })] as const);
  return (
    <VStack role="status" hAlign="center">
      <StateText state={state}>{label}</StateText>
    </VStack>
  );
}

/** The page's h1 and the server's reachability. */
function CardTop() {
  return (
    <VStack gap={2} hAlign="center">
      <Heading level={roles.heading.section} accessibilityLevel={1}>
        {t("app.signIn.heading")}
      </Heading>
      <ServerReachability />
    </VStack>
  );
}

/** Where the management key comes from, folded under a supporting-size line. */
function KeyHelp() {
  return (
    <Collapsible
      trigger={
        <Text type="supporting" color="secondary">
          {t("app.signIn.helpTitle")}
        </Text>
      }
      defaultIsOpen={false}
    >
      <Text type="supporting" color="secondary">
        {t("app.signIn.help", { setting: "management.secret-key" })}
      </Text>
    </Collapsible>
  );
}

/**
 * Raw input, a documented exception (REQUIREMENTS.md): the username a password manager files the
 * key under, as Chromium's guidance for single-field sign-in forms asks. Astryx's VisuallyHidden
 * is a span and must not wrap a control.
 */
function SavedUsername() {
  return (
    <input
      type="text"
      name="username"
      autoComplete="username"
      value={location.host}
      readOnly
      hidden
    />
  );
}

/** Sign in with the typed key, one request per press, and say what went wrong. */
function useSubmit(input: RefObject<HTMLInputElement | null>) {
  const { signIn, refused } = useSession();
  const [failure, setFailure] = useState(refused);
  const [busy, setBusy] = useState(false);
  // One request per press: the ref blocks a second submit before the busy state renders.
  const pending = useRef(false);

  const submit = async (secret: string, remember: boolean) => {
    if (pending.current) return;
    if (!secret) {
      setFailure(t("app.signIn.keyRequired"));
      input.current?.focus();
      return;
    }
    pending.current = true;
    // The shell loads while the key is checked.
    preloadSignedIn();
    setBusy(true);
    setFailure("");
    try {
      await signIn(secret, remember);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
      setBusy(false);
      pending.current = false;
      input.current?.focus();
    }
  };
  return { failure, setFailure, busy, submit };
}

/** Sign in with a passkey: one prompt at a time, taken back by `stop` or when the page goes. */
function usePasskey() {
  const { signInWithPasskey } = useSession();
  const { start, abort } = useAbort();
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  // From the finish request until its result: aborting it could leave a session nobody sees.
  const finishing = useRef(false);
  // The same for what is drawn; the ref holds before the next render too.
  const [isFinishing, setFinishing] = useState(false);

  const finish = (isUnderWay: boolean) => {
    finishing.current = isUnderWay;
    setFinishing(isUnderWay);
  };
  const ask = async (remember: boolean) => {
    const signal = start();
    preloadSignedIn();
    setBusy(true);
    setFailure("");
    try {
      await signInWithPasskey(remember, signal, () => finish(true));
    } catch (error) {
      finish(false);
      // Whoever aborted it has said what the form shows now.
      if (signal.aborted) return;
      if (!isCancelled(error)) setFailure(error instanceof Error ? error.message : String(error));
      setBusy(false);
    }
  };
  const stop = () => {
    abort();
    setBusy(false);
    setFailure("");
  };
  return { failure, busy, finishing, isFinishing, ask, stop };
}

/** The second way in, under the key's own button. */
function PasskeyButton({
  passkey,
  isDisabled,
  onPress,
}: {
  passkey: ReturnType<typeof usePasskey>;
  /** While the key is being checked. */
  isDisabled: boolean;
  onPress: () => void;
}) {
  return (
    <>
      <Divider label={t("app.signIn.or")} />
      <Button
        label={t("app.signIn.passkey")}
        icon={<Icon icon={icons.passkey} size="sm" />}
        variant="secondary"
        size="lg"
        width="100%"
        isLoading={passkey.busy}
        isDisabled={isDisabled}
        onClick={onPress}
      />
      {passkey.failure && (
        <VStack role="alert">
          <StateText state="attention">{passkey.failure}</StateText>
        </VStack>
      )}
    </>
  );
}

const loadKeyLookup = () => import("./KeyLookup.tsx");

/** The card, and under it the way to a client key's lookup, which takes the card's place. */
function SignInCard({
  passkey,
  isChecking,
  children,
}: {
  passkey: ReturnType<typeof usePasskey>;
  /** While the management key is being checked. */
  isChecking: boolean;
  children: ReactNode;
}) {
  // State, not Suspense: the form stays until the lookup can take its place.
  const [lookup, setLookup] = useState<Awaited<ReturnType<typeof loadKeyLookup>> | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  if (failed) throw failed.error;
  const lookUp = () => {
    // As for the key's submit: a passkey already on its way to the server is not given up.
    if (passkey.finishing.current) return;
    passkey.stop();
    setLoading(true);
    loadKeyLookup()
      .then(setLookup, (cause: unknown) =>
        setFailed({ error: new PageLoadError("Key lookup chunk failed to load", { cause }) }),
      )
      .finally(() => setLoading(false));
  };
  return (
    <>
      <Card padding={8} width="100%" maxWidth={layout.signInWidth}>
        {lookup ? <lookup.KeyLookup onBack={() => setLookup(null)} /> : children}
      </Card>
      {!lookup && (
        <Button
          label={t("app.keyLookup.heading")}
          icon={<Icon icon={icons.keys} size="sm" />}
          variant="ghost"
          isLoading={isLoading}
          isDisabled={isChecking || passkey.isFinishing}
          onClick={lookUp}
        />
      )}
    </>
  );
}

export function SignIn({ offersPasskeys }: { offersPasskeys: boolean }) {
  const [secret, setSecret] = useState("");
  // Off on every load: the 30-day session is chosen each time.
  const [remember, setRemember] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { failure, setFailure, busy, submit } = useSubmit(input);
  const passkey = usePasskey();
  useDocumentTitle(t("app.document.signInTitle"));

  // A real submit, so the browser's password manager offers to save the key; the form unmounts on
  // success, which Chrome and Firefox take as a finished sign-in.
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (passkey.finishing.current) return;
    passkey.stop();
    void submit(secret, remember);
  };

  return (
    <VStack as="main" minHeight="100dvh" padding={4} gap={4}>
      <HStack hAlign="end">
        <PreferenceMenus />
      </HStack>
      {/* Two growing spacers centre the card in the space below the controls and let it scroll. */}
      <StackItem size="fill" />
      <VStack hAlign="center" gap={6}>
        <BrandLogo />
        <SignInCard passkey={passkey} isChecking={busy}>
          <VStack as="form" gap={4} onSubmit={onSubmit}>
            <CardTop />
            <SavedUsername />
            <KeyField
              label={t("app.signIn.managementKey")}
              kind="sign-in"
              size="lg"
              secret={secret}
              onChange={(value) => {
                // Typing a key is the sign that the shell will be needed.
                preloadSignedIn();
                setSecret(value);
                if (failure) setFailure("");
              }}
              failure={failure}
              htmlName="password"
              inputRef={input}
            />
            <CheckboxInput
              label={t("app.signIn.remember")}
              description={t("app.signIn.rememberDays")}
              value={remember}
              onChange={setRemember}
            />
            <Button
              label={busy ? t("app.signIn.connecting") : t("app.signIn.connect")}
              variant="primary"
              size="lg"
              isLoading={busy}
              width="100%"
              type="submit"
            />
            {offersPasskeys && (
              <PasskeyButton
                passkey={passkey}
                isDisabled={busy}
                onPress={() => {
                  setFailure("");
                  void passkey.ask(remember);
                }}
              />
            )}
            <KeyHelp />
          </VStack>
        </SignInCard>
      </VStack>
      <StackItem size="fill" />
    </VStack>
  );
}

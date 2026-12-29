import { useState, type ReactNode, type Ref } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Collapsible } from "@astryxdesign/core/Collapsible";
import { useClipboard } from "@astryxdesign/core/hooks";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Step, Stepper } from "@astryxdesign/core/Stepper";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { icons } from "../../components/icons.ts";
import { ReadError } from "../../components/ReadError.tsx";
import { t } from "../../lib/i18n.ts";
import { notify } from "../../lib/notify.ts";
import { span } from "../../lib/time.ts";
import { roles } from "../../themes/site/roles.ts";
import { isLostRedirect, isWebAddress, owner } from "./flow.ts";
import type { Flow } from "./settle.ts";
import type { SignIn } from "./useSignIn.ts";

/** Copies `text`; the icon turns into a check, so only a copy that failed gets a toast. */
function useCopy(text: string, copied: string) {
  const { copy, isCopied } = useClipboard({ announce: copied });
  return {
    icon: <Icon icon={isCopied ? "check" : "copy"} size="sm" />,
    onClick: () =>
      void copy(text).then((ok) => ok || notify("error", t("connect.wait.copyFailed"))),
  };
}

function UserCode({ code }: { code: string }) {
  const copyCode = useCopy(code, t("connect.wait.codeCopied"));
  return (
    <HStack gap={2} vAlign="center">
      <Heading level={2} accessibilityLevel={4}>
        {code}
      </Heading>
      <IconButton label={t("connect.wait.copyCode")} variant="ghost" size="sm" {...copyCode} />
    </HStack>
  );
}

/** Whether the sign-in ends only with a pasted address: the redirect cannot reach the server. */
const mustPaste = (flow: Flow | null) =>
  !!flow && !flow.device && isLostRedirect(flow.url, location.hostname);

/**
 * The field for the address of the page that did not load, which carries the code. An ordinary one:
 * the browser's address bar shows the code as well, and password managers offer to save a password.
 */
function AddressField({ signIn, isStep = false }: { signIn: SignIn; isStep?: boolean }) {
  const [address, setAddress] = useState("");
  const [failure, setFailure] = useState("");
  const [isSending, setSending] = useState(false);
  // A sign-in takes one address.
  const isTaken = signIn.flow?.phase !== "wait" || signIn.flow.callbackSent;
  const send = async () => {
    if (isSending) return;
    const value = address.trim();
    if (!isWebAddress(value)) return setFailure(t("connect.paste.invalid"));
    setFailure("");
    setSending(true);
    setFailure(await signIn.sendCallback(value));
    setSending(false);
  };
  const field = (
    <TextInput
      label={t("connect.paste.label")}
      // The step's own text stands in for it.
      isLabelHidden={isStep}
      value={address}
      onChange={setAddress}
      onEnter={() => void send()}
      autoComplete="off"
      isDisabled={isTaken}
      status={failure ? { type: "error", message: failure } : undefined}
    />
  );
  const button = (
    <Button
      label={isStep ? t("connect.paste.finish") : t("connect.paste.send")}
      isLoading={isSending}
      isDisabled={isTaken}
      onClick={() => void send()}
    />
  );
  if (isStep)
    return (
      <VStack gap={2}>
        {field}
        <HStack>{button}</HStack>
      </VStack>
    );
  return (
    <HStack gap={2} vAlign="end" paddingBlockStart={2}>
      <StackItem size="fill">{field}</StackItem>
      {button}
    </HStack>
  );
}

/** For a redirect that can reach the server: the field, folded away in case it does not. */
function PasteAddress({ signIn }: { signIn: SignIn }) {
  return (
    <Collapsible
      trigger={
        <Text type="supporting" color="secondary">
          {t("connect.paste.trigger")}
        </Text>
      }
      defaultIsOpen={false}
    >
      <AddressField signIn={signIn} />
    </Collapsible>
  );
}

/** For a redirect that cannot: approving and pasting the address, both open. */
function PasteSteps({ signIn, links }: { signIn: SignIn; links: ReactNode }) {
  return (
    <Stepper activeStep={0} orientation="vertical" label={t("connect.paste.steps")}>
      <Step
        step={0}
        indicator="number"
        label={t("connect.paste.approve")}
        description={t("connect.paste.approveHint")}
      >
        {links}
      </Step>
      <Step
        step={1}
        indicator="number"
        label={t("connect.paste.address")}
        description={t("connect.paste.addressHint")}
      >
        <AddressField signIn={signIn} isStep />
      </Step>
    </Stepper>
  );
}

/** What the wizard is waiting for now. */
function progress(flow: Flow | null, polledAt: number) {
  if (!flow) return t("connect.wait.starting");
  if (flow.phase === "verifying") return t("connect.wait.checking");
  if (flow.callbackSent) return t("connect.wait.finishing");
  if (!flow.expiresAt)
    return mustPaste(flow) ? t("connect.paste.waiting") : t("connect.wait.updates");
  const left = flow.expiresAt - Math.max(polledAt, flow.at);
  return left > 0
    ? t("connect.wait.expiresIn", { time: span(left) })
    : t("connect.wait.codeExpired");
}

type WaitingProps = { provider: string; signIn: SignIn; lead: Ref<HTMLButtonElement> };

/** Step 2 of a sign-in: the provider's page to approve on, once it is asked for. */
export function Waiting(props: WaitingProps) {
  const { provider, signIn, lead } = props;
  return (
    <VStack gap={5}>
      <VStack gap={1}>
        <Heading level={roles.heading.card}>
          {t("connect.wait.title", { owner: owner(provider) })}
        </Heading>
        {!mustPaste(signIn.flow) && (
          <Text color="secondary">
            {signIn.flow?.userCode ? t("connect.wait.enterCode") : t("connect.wait.approve")}
          </Text>
        )}
        {provider === "copilot" && <Text color="secondary">{t("connect.wait.copilotPlan")}</Text>}
      </VStack>
      {signIn.isStarted ? (
        <SignInPage {...props} />
      ) : (
        <HStack>
          <Button
            ref={lead}
            label={t("connect.wait.get")}
            variant="primary"
            onClick={() => void signIn.start(provider)}
          />
        </HStack>
      )}
    </VStack>
  );
}

/** The link to the provider's page, and what is waited for. */
function SignInPage({ signIn, lead }: WaitingProps) {
  const { flow, statusError } = signIn;
  const copyLink = useCopy(flow?.url ?? "", t("connect.wait.linkCopied"));
  const isWaiting = flow?.phase === "wait";
  const hasSteps = mustPaste(flow);
  const links = (
    <HStack gap={2} wrap="wrap">
      <Button
        ref={lead}
        label={t("connect.wait.open")}
        variant="primary"
        icon={<Icon icon={icons.external} size="sm" />}
        isLoading={!flow}
        href={flow?.url}
        target="_blank"
        rel="noopener noreferrer"
      />
      <Button label={t("connect.wait.copyLink")} isLoading={!flow} {...copyLink} />
    </HStack>
  );
  return (
    <>
      {flow?.userCode && <UserCode code={flow.userCode} />}
      {hasSteps ? <PasteSteps signIn={signIn} links={links} /> : links}
      {isWaiting && statusError !== null ? (
        <ReadError error={statusError} what={t("connect.wait.status")} retry={signIn.retryStatus} />
      ) : (
        <HStack gap={2} vAlign="center">
          <Spinner size="sm" />
          <Text type="supporting" color="secondary">
            {progress(flow, signIn.polledAt)}
          </Text>
        </HStack>
      )}
      {isWaiting && !flow.device && !hasSteps && <PasteAddress signIn={signIn} />}
    </>
  );
}

// "Add an account", a wizard of three steps: choose the provider, approve on its page or fill in
// what it gave, the result. Opened for one provider (`connect=<provider>`) it leaves the first step
// out; a press has then asked for the sign-in, a reload of the address has not. A sign-in moves on
// by itself when the provider answers, so that step has no button for it.
import { useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Layout";
import { forgetPress, isPressed } from "../../app/connectEntry.ts";
import { useHashParams } from "../../app/useHashRoute.ts";
import { icons } from "../../components/icons.ts";
import { familyName } from "../../components/keyFamilies.ts";
import { useAvailable } from "../../app/useAvailable.ts";
import { providerIcon } from "../../components/ProviderIcon.tsx";
import { ReadError } from "../../components/ReadError.tsx";
import { Choices, Wizard } from "../../components/Wizard.tsx";
import { routes } from "../../lib/api/routes.ts";
import { label } from "../../lib/credentials.ts";
import { t } from "../../lib/i18n.ts";
import { canConnect, signInProviders } from "../../lib/signInProviders.ts";
import { joinHan } from "../../lib/words.ts";
import { roles } from "../../themes/site/roles.ts";
import { FileFields, KeyFields } from "./Fields.tsx";
import { keyFamily } from "./keyForm.ts";
import { signInOutcome, type Outcome } from "./outcome.ts";
import { useKeyForm, type KeyFormState } from "./useKeyForm.ts";
import { useSignIn, type SignIn } from "./useSignIn.ts";
import { useVertexImport, type VertexState } from "./useVertexImport.ts";
import { Waiting } from "./Waiting.tsx";

const KEY = "key";
const VERTEX = "vertex";
/** Everything but these two is a provider to sign in with. */
const isSignIn = (way: string) => way !== KEY && way !== VERTEX;

function nameOf(way: string) {
  if (way === KEY) return t("connect.way.apiKey");
  return way === VERTEX ? t("connect.way.vertex") : label(way);
}

/** The ways this server has, in the two groups of the first step. */
function useWays(gone: string[]) {
  const isAvailable = useAvailable();
  return {
    signIns: isAvailable(routes.startSignIn)
      ? signInProviders.filter((provider) => !gone.includes(provider))
      : [],
    others: isAvailable(routes.importCredential) ? [VERTEX, KEY] : [KEY],
  };
}

/** How the chosen way ended; null while it has not. An import or a key that failed stays a form. */
function outcomeOf(
  way: string,
  { signIn, vertex, keys }: { signIn: SignIn; vertex: VertexState; keys: KeyFormState },
): Outcome | null {
  if (isSignIn(way)) return signInOutcome(way, signIn);
  if (way === KEY)
    return keys.added
      ? { isFailed: false, title: t("connect.result.keyAdded"), description: keys.added }
      : null;
  return vertex.done
    ? {
        isFailed: false,
        title: t("connect.result.added", { provider: nameOf(VERTEX) }),
        description: vertex.done.email || vertex.done.project_id,
      }
    : null;
}

/** The wizard's state: the way chosen, the step it is at, and the moves between steps. */
function useConnect() {
  const [params] = useHashParams();
  const [family] = useState(() => keyFamily(params.connect));
  const [from] = useState(() => {
    if (family) return KEY;
    return params.connect && canConnect(params.connect) ? params.connect : null;
  });
  const [isAsked] = useState(() => isPressed(from));
  const signIn = useSignIn();
  const vertex = useVertexImport();
  const keys = useKeyForm(family);
  const ways = useWays(signIn.gone);
  const all = [...ways.signIns, ...ways.others];
  const [picked, setPicked] = useState(from ?? all[0]);
  const [isChoosing, setChoosing] = useState(!from);
  const way = isChoosing && !all.includes(picked) ? all[0] : picked;
  const outcome = isChoosing ? null : outcomeOf(way, { signIn, vertex, keys });

  const enter = () => {
    setPicked(way);
    setChoosing(false);
    if (isSignIn(way)) void signIn.start(way);
  };
  useEffect(() => {
    forgetPress();
    if (isAsked && from && isSignIn(from)) void signIn.start(from);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the provider it opened with
  }, []);

  return {
    from,
    way,
    ways,
    choose: setPicked,
    signIn,
    vertex,
    keys,
    step: isChoosing ? 0 : outcome ? 2 : 1,
    outcome,
    /** A write that cannot be called back once sent. */
    busy: vertex.busy || keys.busy,
    enter,
    back: () => {
      signIn.leave();
      setChoosing(true);
    },
    another: () => {
      vertex.reset();
      keys.reset();
      if (from) return enter();
      signIn.leave();
      setChoosing(true);
    },
  };
}

type Connecting = ReturnType<typeof useConnect>;

const card = (way: string) => ({
  id: way,
  name: nameOf(way),
  icon: way === KEY ? icons.keys : providerIcon(way),
});

function Ways({ connecting }: { connecting: Connecting }) {
  const { ways, way, choose } = connecting;
  return (
    <VStack gap={5}>
      {ways.signIns.length > 0 && (
        <Choices
          title={t("connect.way.signIn")}
          items={ways.signIns.map(card)}
          chosen={way}
          onChoose={choose}
        />
      )}
      <Choices
        title={t("connect.way.other")}
        items={ways.others.map(card)}
        chosen={way}
        onChoose={choose}
      />
    </VStack>
  );
}

function Result({ outcome, connecting }: { outcome: Outcome; connecting: Connecting }) {
  const { signIn } = connecting;
  const reread = signIn.flow?.reread ?? null;
  return (
    <VStack gap={roles.gap.card}>
      <EmptyState
        title={outcome.title}
        description={outcome.description}
        icon={
          <Icon
            icon={outcome.isFailed ? icons.attention : icons.ready}
            size="lg"
            color={outcome.isFailed ? "error" : "success"}
          />
        }
        headingLevel={roles.heading.card}
      />
      {reread !== null && (
        <ReadError error={reread} what={t("connect.result.accounts")} retry={signIn.reread} />
      )}
    </VStack>
  );
}

/** The foot's first button: one step back where there is one, else out of the wizard. */
function Back({ connecting, onClose }: { connecting: Connecting; onClose: () => void }) {
  const { step, from, outcome, busy } = connecting;
  if (step === 1 && !from)
    return <Button label={t("connect.step.back")} isDisabled={busy} onClick={connecting.back} />;
  if (outcome && !outcome.isFailed)
    return <Button label={t("connect.step.another")} onClick={connecting.another} />;
  return <Button label={t("app.dialog.cancel")} isDisabled={busy} onClick={onClose} />;
}

/** The foot's one primary action; null while a sign-in waits, whose primary is the page to open. */
function nextOf({ step, way, outcome, enter, keys, vertex }: Connecting, onClose: () => void) {
  if (step === 0) return { label: t("connect.step.continue"), onClick: enter };
  if (outcome?.isFailed) return { label: t("connect.step.retry"), onClick: enter };
  if (outcome) return { label: t("connect.step.done"), onClick: onClose };
  if (way === KEY)
    return {
      label: t("connect.key.add"),
      onClick: keys.submit,
      isLoading: keys.busy || keys.config.isPending,
    };
  if (way === VERTEX)
    return { label: t("connect.vertex.upload"), onClick: vertex.submit, isLoading: vertex.busy };
  return null;
}

function stepsOf({ from, way }: Connecting) {
  const second =
    way === KEY
      ? t("connect.step.key")
      : way === VERTEX
        ? t("connect.step.file")
        : t("connect.step.authorize");
  return [...(from ? [] : [t("connect.step.provider")]), second, t("connect.step.result")];
}

function titleOf({ from, keys }: Connecting) {
  if (from === KEY)
    return joinHan(t("connect.page.titleKey", { provider: familyName(keys.form.family) }));
  return from ? t("connect.page.titleFor", { provider: nameOf(from) }) : t("connect.page.title");
}

/** Focus stays in the wizard when the button that had it is gone: it goes to the step's own. */
function useLead(moment: string) {
  const lead = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) lead.current?.focus();
  }, [moment]);
  return lead;
}

export function Connect({ onClose }: { onClose: () => void }) {
  const connecting = useConnect();
  const { from, way, step, outcome, signIn, keys, vertex, busy } = connecting;
  const lead = useLead(`${step} ${signIn.flow?.id ?? 0}`);
  const close = () => !busy && onClose();
  const next = nextOf(connecting, close);
  return (
    <Wizard
      title={titleOf(connecting)}
      label={t("connect.step.label")}
      steps={stepsOf(connecting)}
      at={from ? step - 1 : step}
      isFailed={outcome?.isFailed}
      onClose={close}
      back={<Back connecting={connecting} onClose={close} />}
      next={next && <Button ref={lead} variant="primary" {...next} />}
    >
      {step === 0 && <Ways connecting={connecting} />}
      {step === 1 && isSignIn(way) && <Waiting provider={way} signIn={signIn} lead={lead} />}
      {step === 1 && way === KEY && <KeyFields keys={keys} />}
      {step === 1 && way === VERTEX && <FileFields vertex={vertex} />}
      {/* The region stays while its content changes, so the result is announced. */}
      <VStack role="status">
        {outcome && <Result outcome={outcome} connecting={connecting} />}
      </VStack>
    </Wizard>
  );
}

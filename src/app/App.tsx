import { useEffect, useRef, useState } from "react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Center } from "@astryxdesign/core/Center";
import {
  InternationalizationProvider,
  type ProviderMessagesByLocale,
} from "@astryxdesign/core/i18n";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Theme } from "@astryxdesign/core/theme";
import { ToastViewport } from "@astryxdesign/core/Toast";
import { passkeysWorkHere } from "../lib/api/passkeys.ts";
import { localeName, setLocale as selectLocale, t, type Locale } from "../lib/i18n.ts";
import { notify } from "../lib/notify.ts";
import { hasPasskeys } from "../lib/passkey.ts";
import { siteTheme } from "../themes/site/index.ts";
import { ToastBridge } from "./Notices.tsx";
import {
  initialLocale,
  initialMode,
  PreferencesContext,
  storeLocale,
  storeMode,
  switchMessages,
  type ThemeMode,
} from "./preferences.ts";
import { loadedSignedIn, loadSignedIn, PageLoadError, preloadSignedIn } from "./chunks.ts";
import { QueryBoundary } from "./QueryBoundary.tsx";
import { queryClient } from "./queryClient.ts";
import { SessionProvider, useSession } from "./Session.tsx";
import { SignIn } from "./SignIn.tsx";

// The session cookie is checked before anything shows; the shell and page load in the meantime.
preloadSignedIn();

/** How long a session check shows only the page background, so a quick one does not flash. */
const QUIET_WAIT = 400;

/** While the session cookie is checked: the page background, then a spinner naming the server. */
function RestoreWait() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), QUIET_WAIT);
    return () => clearTimeout(timer);
  }, []);
  if (!shown) return null;
  return (
    <Center axis="both" minHeight="100dvh">
      <Spinner label={t("app.signIn.restoring", { host: location.host })} />
    </Center>
  );
}

/**
 * The shell once its chunk and the current page's are in; until then the restore wait goes on.
 * State, not Suspense: a revealed boundary is held back for up to 300 ms. A failed load is thrown
 * to the boundary around it.
 */
function SignedIn() {
  const [shell, setShell] = useState(loadedSignedIn);
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  useEffect(() => {
    if (shell) return;
    let live = true;
    loadSignedIn().then(
      (module) => live && setShell(module),
      (cause: unknown) =>
        live && setFailed({ error: new PageLoadError("Shell chunk failed to load", { cause }) }),
    );
    return () => {
      live = false;
    };
  }, [shell]);
  if (failed) throw failed.error;
  return shell ? <shell.default /> : <RestoreWait />;
}

/** How long the sign-in form waits to learn whether it offers passkeys; then it does without. */
const OFFER_LIMIT = 2_000;

/** The sign-in form, once it is known how tall it is: with the passkey button or without. */
function SignedOut() {
  const offer = useQuery({
    queryKey: ["sign-in", "passkeys"],
    // Never fails: a failed read that is tried again would take the form away with what is typed.
    queryFn: ({ signal }) => {
      const limited = AbortSignal.any([signal, AbortSignal.timeout(OFFER_LIMIT)]);
      return passkeysWorkHere(limited).catch(() => false);
    },
    enabled: hasPasskeys(),
  });
  return offer.isLoading ? <RestoreWait /> : <SignIn offersPasskeys={offer.data === true} />;
}

/** Shell or sign-in; neither shows while the session cookie is checked, so the wrong one never flashes. */
function Gate() {
  const { signedIn, restoring } = useSession();
  if (restoring) return <RestoreWait />;
  return signedIn ? (
    <QueryBoundary resetKey="signed-in">
      <SignedIn />
    </QueryBoundary>
  ) : (
    <QueryBoundary resetKey="signed-out">
      <SignedOut />
    </QueryBoundary>
  );
}

export function App({ messages: initialMessages }: { messages: ProviderMessagesByLocale }) {
  const [mode, setMode] = useState<ThemeMode>(initialMode);
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [messages, setMessages] = useState(initialMessages);
  const [isToasting, setToasting] = useState(false);
  // Only the latest locale the user picked may commit; an older load that resolves later is dropped.
  const wantedLocale = useRef(locale);
  // t() reads the module's locale; setting it here, before the tree renders, keeps both in step.
  selectLocale(locale);

  const preferences = {
    mode,
    locale,
    setMode(next: ThemeMode) {
      setMode(next);
      storeMode(next);
    },
    setLocale(next: Locale) {
      wantedLocale.current = next;
      void switchMessages(next).then(
        (loaded) => {
          if (wantedLocale.current !== next) return;
          setMessages((m) => ({ ...m, ...loaded }));
          setLocale(next);
          storeLocale(next);
        },
        () => {
          if (wantedLocale.current !== next) return;
          notify("error", t("app.read.failed", { what: localeName(next) }));
        },
      );
    },
  };

  return (
    <QueryClientProvider client={queryClient}>
      <InternationalizationProvider locale={locale} messages={messages}>
        <Theme theme={siteTheme} mode={mode}>
          <PreferencesContext value={preferences}>
            {/* In the top layer only while it holds a toast: a password manager takes an empty region
                there for a page that fights its menu, and turns the menu off. */}
            <ToastViewport position="bottomEnd" maxVisible={1} isTopLayer={isToasting}>
              <ToastBridge onShowing={setToasting} />
              <SessionProvider>
                <Gate />
              </SessionProvider>
            </ToastViewport>
          </PreferencesContext>
        </Theme>
      </InternationalizationProvider>
    </QueryClientProvider>
  );
}

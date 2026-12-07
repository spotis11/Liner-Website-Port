import { useEffect, useRef, useState } from "react";
import { DiscordFill, GhostFill, GoogleFill } from "@mingcute/react";
import { ApiError } from "@/shared/api";
import { dismissToast, showToast } from "@/shared/ui";
import Button from "@/shared/ui/Button";
import { useTranslation } from "@/languages";
import { authErrorMessage, useAuthStore } from "../store/authStore";
import { useProviderSignIn } from "../hooks/useProviderSignIn";
import { LinkAccountDialog } from "./LinkAccountDialog";
import { SignUpEmailDialog } from "./SignUpEmailDialog";

const ERROR_TOAST_ID = "auth-error-toast";

/**
 * Website port: the provider row, wired to THIS port's own backends plus the
 * upstream's own provider flow.
 * - Discord opens the port's OAuth start route (/api/auth/discord/start); the
 *   Next.js callback redirects back with the session in the URL fragment and
 *   DiscordCallbackPage installs it.
 * - Guest mints a real account row via POST /api/auth/guest — no email,
 *   permanent across restarts.
 * - Google rides the UPSTREAM's own provider sign-in (POST /v1/auth/oauth/
 *   google → accounts.google.com → auth.tryliner.fun callback, polled via
 *   /v1/auth/oauth/attempts/:id) relayed same-origin by the /v1 gateway —
 *   exactly the flow the official Liner app runs. Shown whenever the upstream
 *   has the Google provider enabled; linking an existing Liner account
 *   (password proof) and first-time email capture reuse the official dialogs.
 */
export function ProviderSignInButtons({
  disabled,
  onSignedIn,
}: {
  disabled: boolean;
  onSignedIn: () => void;
}) {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const guestLogin = useAuthStore((state) => state.guestLogin);
  const [guestPending, setGuestPending] = useState(false);
  const [failedProvider, setFailedProvider] = useState<string | null>(null);
  const providerSignIn = useProviderSignIn(onSignedIn);

  useEffect(() => {
    if (!failedProvider) return;
    const timer = window.setTimeout(() => {
      setFailedProvider((current) => (current === failedProvider ? null : current));
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [failedProvider]);

  useEffect(() => {
    if (!providerSignIn.error) return;
    showToast(
      tRef.current(`login.providers.errors.${providerSignIn.error}`),
      "error",
      { id: ERROR_TOAST_ID },
    );
  }, [providerSignIn.error]);

  const startDiscord = () => {
    if (disabled || guestPending) return;
    setFailedProvider(null);
    dismissToast(ERROR_TOAST_ID);
    // full redirect — the Discord consent screen takes over from here
    window.location.href = "/api/auth/discord/start";
  };

  const startGoogle = () => {
    if (locked) return;
    setFailedProvider(null);
    dismissToast(ERROR_TOAST_ID);
    // the hook opens the upstream authorize url (popup, falling back to a
    // same-tab round trip) and polls the attempt until it resolves
    void providerSignIn.start("google");
  };

  const startGuest = async () => {
    if (disabled || guestPending) return;
    setFailedProvider(null);
    dismissToast(ERROR_TOAST_ID);
    setGuestPending(true);
    try {
      // the store action runs every sign-in gate (status flip, caches,
      // switcher capture) — the raw api call would leave the app gated
      await guestLogin();
      onSignedIn();
    } catch (error) {
      const message =
        error instanceof ApiError
          ? authErrorMessage(error)
          : tRef.current("login.providers.errors.failed");
      showToast(message, "error", { id: ERROR_TOAST_ID });
      setFailedProvider("guest");
    } finally {
      setGuestPending(false);
    }
  };

  const locked =
    disabled ||
    guestPending ||
    providerSignIn.starting !== null ||
    providerSignIn.waitingFor !== null;
  const googlePending =
    providerSignIn.starting === "google" ||
    providerSignIn.waitingFor === "google";

  return (
    <div className="flex flex-col">
      <div className="grid grid-cols-3 gap-[8px]">
        <Button
          type="button"
          variant="secondary"
          disabled={locked}
          onClick={startDiscord}
          className={`h-[38px] w-full gap-[8px] px-[10px] text-[13px] transition-colors duration-300 ${
            failedProvider === "discord"
              ? "!bg-red-500/[0.15] hover:!bg-red-500/[0.2]"
              : ""
          }`}
        >
          <DiscordFill size={16} />
          <span>{t("login.providers.discord")}</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={locked}
          onClick={startGoogle}
          className={`h-[38px] w-full gap-[8px] px-[10px] text-[13px] transition-colors duration-300 ${
            failedProvider === "google"
              ? "!bg-red-500/[0.15] hover:!bg-red-500/[0.2]"
              : ""
          }`}
        >
          {googlePending ? (
            <span className="h-[14px] w-[14px] animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <GoogleFill size={16} />
          )}
          <span>{t("login.providers.google")}</span>
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={locked}
          onClick={() => void startGuest()}
          className={`h-[38px] w-full gap-[8px] px-[10px] text-[13px] transition-colors duration-300 ${
            failedProvider === "guest"
              ? "!bg-red-500/[0.15] hover:!bg-red-500/[0.2]"
              : ""
          }`}
        >
          {guestPending ? (
            <span className="h-[14px] w-[14px] animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <GhostFill size={16} />
          )}
          <span>{t("login.providers.guest")}</span>
        </Button>
      </div>
      {providerSignIn.waitingFor ? (
        <p className="mt-[10px] mb-0 text-center text-[13px] text-text-tertiary">
          {t("login.providers.waiting")}
        </p>
      ) : null}
      <div className="my-[14px] flex items-center gap-[10px]">
        <span className="h-px flex-1 bg-border-primary" />
        <span className="text-caption text-text-tertiary">
          {t("login.providers.or")}
        </span>
        <span className="h-px flex-1 bg-border-primary" />
      </div>
      {providerSignIn.link ? (
        <LinkAccountDialog
          link={providerSignIn.link}
          onConnect={providerSignIn.connect}
          onClose={providerSignIn.cancel}
        />
      ) : null}
      {providerSignIn.signUp ? (
        <SignUpEmailDialog
          signUp={providerSignIn.signUp}
          onSubmit={providerSignIn.finishSignUp}
          onClose={providerSignIn.cancel}
        />
      ) : null}
    </div>
  );
}

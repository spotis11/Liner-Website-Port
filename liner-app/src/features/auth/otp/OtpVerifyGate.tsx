import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeftLine, LockLine, MailSendLine } from "@mingcute/react";
import Button from "@/shared/ui/Button";
import TextInput from "@/shared/ui/TextInput";
import logo from "@/assets/logo.svg";
import { useTranslation } from "@/languages";
import { useOtpGateStore } from "./otpGateStore";
import { cn } from "@/shared/lib";

/**
 * EMAIL OTP GATE — "Device verification" screen (the owner's reference is
 * GitHub's, restyled in Liner dark). While it is open the sign-in does not
 * exist yet: the session sits vaulted server-side and only the emailed
 * 6-digit code releases it. Rendered as a full-screen opaque overlay so no
 * app surface is reachable behind it.
 */

function useSecondsUntil(iso: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [iso]);
  if (!iso) return null;
  const left = Math.round((new Date(iso).getTime() - now) / 1000);
  return Number.isFinite(left) ? Math.max(left, 0) : null;
}

export function OtpVerifyGate() {
  const { t } = useTranslation();
  const challenge = useOtpGateStore((state) => state.challenge);
  const submitting = useOtpGateStore((state) => state.submitting);
  const resending = useOtpGateStore((state) => state.resending);
  const error = useOtpGateStore((state) => state.error);
  const attemptsLeft = useOtpGateStore((state) => state.attemptsLeft);
  const resendAvailableAt = useOtpGateStore(
    (state) => state.resendAvailableAt,
  );
  const submit = useOtpGateStore((state) => state.submit);
  const resend = useOtpGateStore((state) => state.resend);
  const clearError = useOtpGateStore((state) => state.clearError);
  const cancel = useOtpGateStore((state) => state.cancel);

  const [code, setCode] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const isTotp = challenge?.method === "totp";

  const resendIn = useSecondsUntil(resendAvailableAt);
  const expiryLabel = useMemo(() => {
    if (!challenge?.expiresAt) return "";
    return new Date(challenge.expiresAt).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
  }, [challenge?.expiresAt]);

  useEffect(() => {
    if (challenge) {
      setCode("");
      // the gate replaces the form — focus lands on the code entry
      window.setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [challenge?.challengeId]);

  if (typeof document === "undefined") return null;

  const errorMessage = error
    ? error === "expired"
      ? t("login.otp.error_expired")
      : error === "too_many"
        ? t("login.otp.error_too_many")
        : error === "send_failed"
          ? t("login.otp.error_send_failed")
          : attemptsLeft != null && attemptsLeft > 0
            ? `${t("login.otp.error_invalid")} ${t("login.otp.attempts_left", { attempts: attemptsLeft })}`
            : t("login.otp.error_invalid")
    : "";

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || code.trim().length < 6) return;
    void submit(code.trim());
  };

  const handleResend = () => {
    if (resending || (resendIn ?? 0) > 0) return;
    void resend().then(() => {
      setCode("");
      inputRef.current?.focus();
    });
  };

  return createPortal(
    <AnimatePresence>
      {challenge && (
        <motion.div
          key="otp-gate"
          role="dialog"
          aria-modal="true"
          aria-label={t("login.otp.title")}
          data-no-window-drag
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className={cn(
            "fixed inset-0 z-[9999] overflow-y-auto",
            "bg-bg-canvas dark:bg-[#050506]",
          )}
        >
          <div className="flex min-h-full w-full flex-col px-[24px] py-[24px]">
            <button
              type="button"
              onClick={cancel}
              className={cn(
                "flex h-[34px] w-[34px] items-center justify-center rounded-full",
                "bg-fill text-text-secondary transition-colors hover:text-text-primary",
              )}
              aria-label={t("login.otp.back")}
              title={t("login.otp.back")}
            >
              <ArrowLeftLine size={18} />
            </button>

            <div className="mx-auto flex w-full max-w-[420px] flex-col items-center pt-[6vh]">
              <img
                src={logo}
                alt="Liner"
                className="theme-logo h-[34px] w-auto object-contain select-none"
              />
              <h1 className="mt-[14px] text-center text-[24px] font-[650] leading-[1.15] tracking-[-0.03em] text-text-primary">
                {t("login.otp.title")}
              </h1>

              {/* verification card — GitHub's "Email" card, Liner skin */}
              <div
                className={cn(
                  "mt-[22px] w-full rounded-item border border-black/[0.06] p-[22px]",
                  "bg-fill/40 dark:border-white/[0.07] dark:bg-white/[0.03]",
                )}
              >
                <div className="flex flex-col items-center text-center">
                  <span
                    className={cn(
                      "flex h-[46px] w-[46px] items-center justify-center rounded-full",
                      "bg-fill text-text-primary",
                    )}
                  >
                    {isTotp ? <LockLine size={22} /> : <MailSendLine size={22} />}
                  </span>
                  <h2 className="mt-[10px] text-[17px] font-[600] text-text-primary">
                    {isTotp
                      ? t("login.otp.totp_heading")
                      : t("login.otp.heading")}
                  </h2>
                  <p className="mt-[8px] text-[13px] leading-[1.5] text-text-secondary">
                    {isTotp
                      ? t("login.otp.totp_line")
                      : t("login.otp.sent_line", {
                          email: challenge.maskedEmail,
                        })}{" "}
                    {expiryLabel
                      ? t("login.otp.expires_line", { time: expiryLabel })
                      : ""}
                  </p>
                </div>

                <form
                  noValidate
                  onSubmit={handleSubmit}
                  className="mt-[16px] flex flex-col"
                >
                  <label
                    htmlFor="otp-code"
                    className="mb-[7px] text-caption font-[500] text-text-secondary"
                  >
                    {t("login.otp.code_label")}
                  </label>
                  <TextInput
                    id="otp-code"
                    ref={inputRef}
                    autoFocus
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    spellCheck={false}
                    placeholder="XXXXXX"
                    maxLength={6}
                    value={code}
                    hasError={Boolean(error)}
                    aria-invalid={Boolean(error)}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, "");
                      setCode(digits.slice(0, 6));
                      if (error) clearError();
                    }}
                    className="border-0 bg-fill text-center text-[18px] tracking-[0.35em] dark:bg-white/[0.05]"
                    disabled={submitting}
                  />
                  {errorMessage ? (
                    <p
                      role="alert"
                      className="m-0 mt-[8px] text-caption leading-[1.4] text-red-400"
                    >
                      {errorMessage}
                    </p>
                  ) : null}
                  <Button
                    type="submit"
                    variant="primary"
                    className="mt-[14px] w-full"
                    disabled={submitting || code.trim().length < 6}
                  >
                    {submitting ? t("login.otp.verifying") : t("login.otp.verify")}
                  </Button>
                </form>

                {/* the owner's rule: always point people at the spam folder */}
                {!isTotp ? (
                  <p className="mb-0 mt-[12px] text-center text-caption leading-[1.45] text-text-tertiary">
                    {t("login.otp.spam_hint")}
                  </p>
                ) : null}
                {challenge.devCode ? (
                  <p className="mb-0 mt-[6px] text-center text-caption text-amber-400">
                    [dev] code: {challenge.devCode}
                  </p>
                ) : null}
              </div>

              {/* trouble card — GitHub's "Having trouble verifying via email?" */}
              <div
                className={cn(
                  "mt-[16px] w-full rounded-item border border-black/[0.06] p-[18px]",
                  "bg-fill/40 dark:border-white/[0.07] dark:bg-white/[0.03]",
                )}
              >
                <p className="m-0 text-[13px] font-[600] text-text-primary">
                  {t("login.otp.trouble_title")}
                </p>
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={isTotp || resending || (resendIn ?? 0) > 0}
                  className={cn(
                    "mt-[8px] text-[13px] underline underline-offset-2",
                    isTotp
                      ? "hidden"
                      : resending || (resendIn ?? 0) > 0
                        ? "cursor-default text-text-tertiary"
                        : "text-[#a78bfa] hover:text-text-primary",
                  )}
                >
                  {resendIn != null && resendIn > 0
                    ? t("login.otp.resend_in", { seconds: resendIn })
                    : t("login.otp.resend")}
                </button>
                <button
                  type="button"
                  onClick={cancel}
                  className="mt-[6px] block text-[13px] text-text-secondary underline underline-offset-2 hover:text-text-primary"
                >
                  {t("login.otp.back")}
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

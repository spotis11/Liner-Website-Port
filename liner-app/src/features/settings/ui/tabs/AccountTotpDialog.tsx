import { useEffect, useState } from "react";
import { renderSVG } from "uqr";
import { useTranslation } from "@/languages";
import TextInput from "@/shared/ui/TextInput";
import { AccountField, AccountFormDialog } from "./AccountFormDialog";
import type { TotpSetupAnswer } from "./useAccountTotp";

/**
 * Google Authenticator setup / management. Off: the QR (plus the manual key)
 * and a code field that confirms the app actually has the secret. On: a code
 * field that turns the factor off. Codes are checked by /api/auth/totp/*.
 */
export function AccountTotpDialog({
  open,
  enabled,
  onClose,
  onChanged,
  startSetup,
  enable,
  disable,
}: {
  open: boolean;
  enabled: boolean;
  onClose: () => void;
  onChanged: () => void;
  startSetup: () => Promise<TotpSetupAnswer>;
  enable: (code: string) => Promise<void>;
  disable: (code: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [setup, setSetup] = useState<TotpSetupAnswer | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCode("");
      setError(null);
      setSetup(null);
    }
  }

  // Opening the dialog while the factor is off starts a fresh pending secret
  // so the QR is already there when the panel paints.
  useEffect(() => {
    if (!open || enabled) return;
    let live = true;
    setBusy(true);
    setError(null);
    void startSetup()
      .then((answer) => {
        if (live) setSetup(answer);
      })
      .catch(() => {
        if (live) setError(t("settings.account.authenticator.setup_failed"));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, enabled]);

  const submit = async () => {
    if (busy) return;
    const clean = code.replace(/\D/g, "");
    if (clean.length !== 6) {
      setError(t("settings.account.authenticator.code_required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (enabled) await disable(clean);
      else await enable(clean);
      onChanged();
      onClose();
    } catch {
      setError(t("settings.account.authenticator.error"));
    } finally {
      setBusy(false);
    }
  };

  const qr = setup ? renderSVG(setup.otpauthUrl, { ecc: "M", border: 2, pixelSize: 4 }) : null;

  return (
    <AccountFormDialog
      open={open}
      title={t("settings.account.authenticator.title")}
      description={
        enabled
          ? t("settings.account.authenticator.enabled_description")
          : t("settings.account.authenticator.dialog_description")
      }
      submitLabel={
        enabled
          ? t("settings.account.authenticator.disable")
          : t("settings.account.authenticator.confirm")
      }
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {enabled ? null : (
        <>
          {qr ? (
            <div
              className="mx-auto w-[168px] overflow-hidden rounded-[12px] bg-white p-[6px] [&_svg]:h-auto [&_svg]:w-full"
              // uqr renders the otpauth URI we just minted — no user text
              dangerouslySetInnerHTML={{ __html: qr }}
            />
          ) : (
            <div className="mx-auto h-[168px] w-[168px] animate-pulse rounded-[12px] bg-fill" />
          )}
          {setup ? (
            <AccountField
              label={t("settings.account.authenticator.secret_label")}
            >
              <code className="select-all break-all rounded-[8px] bg-fill px-[10px] py-[8px] text-center font-mono text-[12px] tracking-[0.12em] text-text-primary dark:bg-white/[0.05]">
                {setup.secret}
              </code>
            </AccountField>
          ) : null}
        </>
      )}
      <AccountField label={t("settings.account.authenticator.code_label")}>
        <TextInput
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          placeholder="XXXXXX"
          maxLength={6}
          value={code}
          hasError={Boolean(error)}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
            if (error) setError(null);
          }}
          className="text-center text-[16px] tracking-[0.35em]"
          disabled={busy}
        />
      </AccountField>
    </AccountFormDialog>
  );
}

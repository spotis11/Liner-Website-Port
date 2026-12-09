import { useCallback, useEffect, useState } from "react";
import { request } from "@/shared/api/http/request";

/**
 * Google Authenticator (TOTP) state for the account tab: whether the factor
 * is on, plus the three calls the setup dialog needs. The routes live behind
 * /api/auth/totp and accept BOTH session kinds: this port's website bearer,
 * and a Liner upstream bearer (the server resolves it against /v1/me). That
 * is why this goes through the shared `request` helper instead of the typed
 * /v1 contract.
 */
export interface TotpSetupAnswer {
  secret: string;
  otpauthUrl: string;
}

export function useAccountTotp(userId: string | undefined) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const supported = Boolean(userId);

  const reload = useCallback(async () => {
    if (!userId) {
      setEnabled(null);
      return null;
    }
    try {
      const answer = (await request({
        method: "GET",
        path: "/api/auth/totp",
      })) as { enabled?: boolean };
      const next = Boolean(answer?.enabled);
      setEnabled(next);
      return next;
    } catch {
      return null;
    }
  }, [userId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const startSetup = useCallback(async (): Promise<TotpSetupAnswer> => {
    return (await request({
      method: "POST",
      path: "/api/auth/totp/setup",
    })) as TotpSetupAnswer;
  }, []);

  const enable = useCallback(async (code: string) => {
    await request({
      method: "POST",
      path: "/api/auth/totp/enable",
      body: JSON.stringify({ code }),
    });
    setEnabled(true);
  }, []);

  const disable = useCallback(async (code: string) => {
    await request({
      method: "POST",
      path: "/api/auth/totp/disable",
      body: JSON.stringify({ code }),
    });
    setEnabled(false);
  }, []);

  return { enabled, supported, reload, startSetup, enable, disable };
}

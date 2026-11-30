import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AddCircleLine, Delete2Line } from "@mingcute/react";
import { useAuthStore } from "@/features/auth";
import { setAuthSession } from "@/shared/api";
import { queryCache } from "@/shared/cache/queryCache";
import { clearPersistedScreenCache, clearScreenCache } from "@/shared/cache/screenCache";
import {
  MAX_SAVED_ACCOUNTS,
  useSavedAccounts,
  type SavedAccount,
} from "@/features/auth/accounts/savedAccounts";
import { userDisplayName } from "@/entities/user";
import { useTranslation } from "@/languages";
import { UserAvatar } from "@/shared/ui";
import { SettingSection } from "../controls";
import { AccountCaption, PlainPill } from "./AccountTiles";

/**
 * Account switcher (website port fork feature) — Settings → Account.
 * Keeps up to 10 full sessions in this browser and swaps between them
 * without anyone losing access (sessions are parked, never signed out).
 */
export function AccountSwitcherSection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const { accounts, activeId, loaded, load, saveCurrent, switchTo, remove } =
    useSavedAccounts();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    if (!loaded) load();
  }, [loaded, load]);

  // keep the live session captured in the list (deduped by user id)
  useEffect(() => {
    if (user?.id) saveCurrent();
  }, [user?.id, saveCurrent]);

  if (!user) return null;

  const isActive = (account: SavedAccount) => account.id === user.id;
  const atCap = accounts.length >= MAX_SAVED_ACCOUNTS;

  const handleSwitch = async (account: SavedAccount) => {
    setBusyId(account.id);
    setNotice(null);
    setSwitching(true);
    try {
      const ok = await switchTo(account.id);
      setNotice(ok ? null : t("settings.account.switcher.switch_failed"));
    } finally {
      setBusyId(null);
      setSwitching(false);
    }
  };

  const handleAdd = async () => {
    // "add an account" parks the live session and opens the login screen.
    // saveCurrent() re-captures the session with its CURRENT tokens (the
    // website refresh flow rotates them — the login-time snapshot in the
    // list would never refresh again). The sign-out here is LOCAL ONLY:
    // logout() retires the session server-side (/api/auth/logout) and
    // kills the parked entry, so switching back later lost access.
    saveCurrent();
    setAuthSession(null);
    useAuthStore.setState({ status: "anonymous", user: null });
    queryCache.clear();
    clearScreenCache();
    clearPersistedScreenCache();
    navigate("/login", { replace: true });
  };

  return (
    <SettingSection
      label={t("settings.account.switcher.title")}
      action={
        <PlainPill
          label={
            atCap
              ? t("settings.account.switcher.add_at_cap", {
                  max: MAX_SAVED_ACCOUNTS,
                })
              : t("settings.account.switcher.add")
          }
          onClick={() => void handleAdd()}
        />
      }
    >
      <div className="flex flex-col gap-[6px] px-[2px]">
        {accounts.map((account) => {
          const active = isActive(account);
          const name =
            account.displayName ??
            account.username ??
            t("settings.account.switcher.unnamed");
          return (
            <div
              key={account.id}
              className={`flex items-center gap-[12px] rounded-[12px] px-[10px] py-[8px] transition-colors ${
                active
                  ? "bg-fill"
                  : "bg-transparent hover:bg-fill/60"
              }`}
            >
              <UserAvatar
                user={{
                  username: account.username,
                  displayName: account.displayName,
                  avatarUrl: account.avatarUrl,
                }}
                size={34}
                className="shrink-0 bg-bg-panel"
              />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-body font-[600] text-text-primary">
                  {name}
                </span>
                <span className="truncate text-caption text-text-tertiary">
                  {account.username ? `@${account.username}` : "\u00a0"}
                </span>
              </div>
              {active ? (
                <span className="shrink-0 text-caption font-[600] text-emerald-500">
                  {t("settings.account.switcher.active")}
                </span>
              ) : (
                <div className="flex shrink-0 items-center gap-[6px]">
                  <PlainPill
                    label={
                      busyId === account.id || switching
                        ? t("settings.account.switcher.switching")
                        : t("settings.account.switcher.switch")
                    }
                    onClick={() => void handleSwitch(account)}
                  />
                  <button
                    type="button"
                    aria-label={t("settings.account.switcher.remove")}
                    title={t("settings.account.switcher.remove")}
                    onClick={() => {
                      remove(account.id);
                      setNotice(null);
                    }}
                    className="inline-flex size-[28px] cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-text-tertiary transition-colors hover:bg-red-500/10 hover:text-red-500"
                  >
                    <Delete2Line size={15} />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {accounts.length === 0 ? (
          <div className="flex items-center gap-[10px] px-[2px] py-[6px] text-caption text-text-tertiary">
            <AddCircleLine size={15} />
            <span>{t("settings.account.switcher.empty")}</span>
          </div>
        ) : null}

        {notice ? (
          <AccountCaption tone="danger">{notice}</AccountCaption>
        ) : null}
        {atCap ? (
          <AccountCaption>
            {t("settings.account.switcher.cap_note", {
              max: MAX_SAVED_ACCOUNTS,
            })}
          </AccountCaption>
        ) : null}
      </div>
    </SettingSection>
  );
}

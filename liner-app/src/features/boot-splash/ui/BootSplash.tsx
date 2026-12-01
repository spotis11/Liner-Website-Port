import { useEffect, useState } from "react";
import { AndroidFill } from "@mingcute/react";
import { useTranslation } from "@/languages";
import logo from "@/assets/logo.svg";
import { useBootSplashStore } from "../store/bootSplashStore";
import {
  BOOT_SPLASH_LEAVE_MS,
  BOOT_SPLASH_MS,
  bootSplashPhaseAt,
  bootStepAt,
} from "../lib/bootSplashTimeline";

const TICK_MS = 250;
const DOT_COUNT = 8;
// The busy ring: dots on a circle, each one lighting in turn, like the
// Windows 10 loading indicator.
const RING_RADIUS_PCT = 40;
const DOT_DELAY_MS = 150;

const KEYFRAMES = `
@keyframes liner-boot-dot { 0%, 100% { opacity: 0.15; } 40% { opacity: 1; } }
@keyframes liner-boot-logo { from { opacity: 0; transform: scale(0.94); } to { opacity: 1; transform: scale(1); } }
@keyframes liner-boot-fade { from { opacity: 0; } to { opacity: 1; } }
`;

/**
 * Full-screen loading screen shown at startup when enabled in Appearance. It
 * covers the app while the home or login screen loads underneath, then fades
 * out to reveal it. Renders nothing once the timeline has finished.
 */
export function BootSplash() {
  const { t } = useTranslation();
  const enabled = useBootSplashStore((state) => state.enabled);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const next = Date.now() - started;
      setElapsed(next);
      if (next >= BOOT_SPLASH_MS + BOOT_SPLASH_LEAVE_MS) {
        window.clearInterval(timer);
      }
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [enabled]);

  if (!enabled) return null;
  const phase = bootSplashPhaseAt(elapsed);
  if (phase === "done") return null;
  const step = bootStepAt(elapsed);
  const leaving = phase === "leaving";

  return (
    <div
      role="status"
      aria-label={t("boot_splash.label")}
      className="fixed inset-0 z-[10000] flex flex-col items-center bg-black text-white"
      style={{
        opacity: leaving ? 0 : 1,
        transition: `opacity ${BOOT_SPLASH_LEAVE_MS}ms ease`,
        pointerEvents: leaving ? "none" : "auto",
      }}
    >
      <style>{KEYFRAMES}</style>

      <div className="flex flex-1 flex-col items-center justify-center">
        <img
          src={logo}
          alt=""
          className="h-[64px] w-auto"
          style={{ animation: "liner-boot-logo 900ms ease-out both" }}
        />
        <p
          className="mt-[18px] font-montserrat text-[28px] font-[600] tracking-[-0.01em]"
          style={{ animation: "liner-boot-fade 900ms ease-out 150ms both" }}
        >
          Liner
        </p>

        <div
          className="relative mt-[44px] h-[56px] w-[56px]"
          style={{ animation: "liner-boot-fade 600ms ease-out 300ms both" }}
          aria-hidden
        >
          {Array.from({ length: DOT_COUNT }, (_, index) => {
            const angle = (index / DOT_COUNT) * Math.PI * 2 - Math.PI / 2;
            const left = 50 + RING_RADIUS_PCT * Math.cos(angle);
            const top = 50 + RING_RADIUS_PCT * Math.sin(angle);
            return (
              <span
                key={index}
                className="absolute h-[6px] w-[6px] rounded-full bg-white motion-reduce:[animation:none]"
                style={{
                  left: `${left}%`,
                  top: `${top}%`,
                  transform: "translate(-50%, -50%)",
                  animation: "liner-boot-dot 1.2s ease-in-out infinite",
                  animationDelay: `${index * DOT_DELAY_MS}ms`,
                }}
              />
            );
          })}
        </div>

        <p
          key={step}
          className="mt-[26px] text-[14px] text-white/70"
          style={{ animation: "liner-boot-fade 400ms ease-out both" }}
        >
          {t(`boot_splash.${step}`)}
        </p>
      </div>

      <p className="flex items-center gap-[6px] pb-[32px] text-[12px] text-white/60">
        {t("boot_splash.powered_by")}
        <AndroidFill size={14} aria-hidden />
      </p>
    </div>
  );
}

export default BootSplash;

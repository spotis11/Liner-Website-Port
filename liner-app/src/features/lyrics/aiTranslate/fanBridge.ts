// The fullscreen player's AI Translate pill lives in the fan layer — a plain
// DOM button injected OUTSIDE the React tree (web-beta/fan-features.ts). The
// pill must toggle the same feature Settings → AI Translate drives, so this
// bridge is the contract between the two worlds:
//
//   fan pill  →  "liner-ai-translate-toggle" event  →  this store flips
//   this store →  mirror to window.__linerAiTranslateEnabled + a
//                 "liner-ai-translate-state" event  →  pill active styling
//
// Installed once at app boot (App.tsx); the pill renders nothing until the
// mirror exists, so the active state is always truthful.

import { useAiTranslateStore } from "./aiTranslateStore";

const TOGGLE_EVENT = "liner-ai-translate-toggle";
const STATE_EVENT = "liner-ai-translate-state";

let installed = false;

export function installAiTranslateFanBridge(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;

  const mirror = (enabled: boolean): void => {
    (window as unknown as { __linerAiTranslateEnabled?: boolean })
      .__linerAiTranslateEnabled = enabled;
    window.dispatchEvent(new CustomEvent(STATE_EVENT, { detail: enabled }));
  };

  mirror(useAiTranslateStore.getState().enabled);
  useAiTranslateStore.subscribe((state) => mirror(state.enabled));

  window.addEventListener(TOGGLE_EVENT, () => {
    const { enabled, setEnabled } = useAiTranslateStore.getState();
    setEnabled(!enabled);
  });
}

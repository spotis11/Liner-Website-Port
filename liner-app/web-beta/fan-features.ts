/*
 * Liner 0.2.20 beta web shell — fan feature layer (DOM side).
 *
 * This layer now ships EMPTY on purpose.
 *
 * It used to inject the AI Translate pill into the fullscreen player's
 * top-right corner (toggling the app's own AI translate through the
 * window-event bridge, features/lyrics/aiTranslate/fanBridge.ts). The owner
 * replaced it: the corner now belongs to the in-app Liner Sync pill — the
 * lyrics sync engine's button, the small Liner logo next to the name
 * (features/lyrics/ui/LyricsSyncButton.tsx), which appears only while the
 * loaded lyrics carry no timing. AI Translate itself remains a real feature
 * (Settings → AI Translate); only the corner button is retired.
 *
 * The pipeline still expects this script to exist and load (build_beta_shell.sh
 * bundles it, index.html references it behind a content-hashed name, the CSP
 * allow-list covers it) — so it stays, doing nothing.
 */

// a deliberate empty module: keeps the bundle (and the lint pass) honest
export {};

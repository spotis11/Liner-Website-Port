/* PWA: register the root-scope service worker (offline shell + install).
 * The website CSP allows only same-origin script FILES (no inline scripts),
 * so the registration lives here instead of an inline <script> block.
 * /sw.js sits at the root, so its scope covers every app route (/ included)
 * — that root scope is what makes the installed PWA start offline. */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("/sw.js").catch(function () {
      /* SW registration failure is non-fatal — the app works online-only */
    });
  });
}

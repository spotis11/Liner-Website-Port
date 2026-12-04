import { useEffect } from "react";

export function CoverSwRegistrar() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    // NOTE: the web port's shim also defines window.linerElectron, but with
    // platform "web" — only a REAL desktop bridge may touch service workers.
    // The old check (`typeof linerElectron !== "undefined"`) treated every
    // web visitor as Electron and UNREGISTERED all workers on boot, which
    // killed the cover cache and the PWA offline shell.
    const bridge = (window as unknown as { linerElectron?: { platform?: string } })
      .linerElectron;
    const isElectron =
      window.location.protocol === "file:" ||
      (Boolean(bridge) && bridge?.platform !== "web");

    if (isElectron) {
      navigator.serviceWorker.getRegistrations().then((registrations) => {
        for (const reg of registrations) {
          void reg.unregister();
        }
      });
      return;
    }

    navigator.serviceWorker
      .register("/cover-sw.js", { scope: "/" })
      .catch(() => {
        // SW registration failure is non-fatal — images still load, just uncached.
      });
  }, []);

  return null;
}

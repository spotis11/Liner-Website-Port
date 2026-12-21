// Browser-side auth proxy for Liner sign-in (v2).
//
// The relay's POST /v1/auth/login and /v1/auth/register are answered by a
// Cloudflare managed challenge when the request comes from the server's
// datacenter IP (503 UPSTREAM_BLOCKED). A real browser can clear that
// challenge, and api.tryliner.fun's CORS policy already allows this origin
// and the signing headers, so those two calls are sent straight to the
// upstream from the browser. If the direct call fails (network, WAF, CORS)
// the request is retried through the relay exactly as before - this shim can
// only help.
(() => {
  const UPSTREAM = "https://api.tryliner.fun";
  const DIRECT = /^\/v1\/auth\/(login|register)(\?|$)/;
  const orig = window.fetch.bind(window);

  function targetOf(input, init) {
    try {
      const raw = typeof input === "string" ? input : input && input.url;
      if (!raw) return null;
      const u = new URL(raw, location.href);
      if (u.origin === UPSTREAM) return null; // never rewrite itself
      if (!DIRECT.test(u.pathname + u.search)) return null;
      // a string URL carries its method in init; a Request carries it itself
      const method = String((input && input.method) || (init && init.method) || "GET").toUpperCase();
      if (method !== "POST") return null;
      return { path: u.pathname + u.search, url: UPSTREAM + u.pathname + u.search };
    } catch (_) {
      return null;
    }
  }

  window.fetch = async function (input, init) {
    const t = targetOf(input, init);
    if (!t) return orig(input, init);
    // Keep a usable copy for the relay fallback: a Request body can only be
    // consumed once.
    let fallbackInput = input;
    try {
      if (typeof input !== "string" && input && typeof input.clone === "function") {
        fallbackInput = input.clone();
      }
      // The app asks for credentials: 'include', but api.tryliner.fun does not
      // send Access-Control-Allow-Credentials, so the browser rejects the
      // response. Cookies are not needed for a password login - ask without
      // them so the CORS check passes.
      let direct;
      if (typeof input === "string") {
        direct = await orig(t.url, { ...(init || {}), credentials: "omit", mode: "cors" });
      } else {
        const body = input.body ? await input.clone().arrayBuffer() : undefined;
        direct = await orig(t.url, {
          method: input.method,
          headers: input.headers,
          body,
          credentials: "omit",
          mode: "cors",
          redirect: input.redirect,
        });
      }
      // 403/503 = Cloudflare challenge; anything else (200, 401 bad password,
      // 400 validation) is a real upstream answer the app must see.
      if (direct.status !== 403 && direct.status !== 503) {
        console.log("[direct-auth]", t.path, "->", direct.status);
        return direct;
      }
      console.warn("[direct-auth] upstream answered", direct.status, "- falling back to relay");
    } catch (e) {
      console.warn("[direct-auth] direct call failed, falling back to relay:", e && e.message);
    }
    return orig(fallbackInput, init);
  };
})();

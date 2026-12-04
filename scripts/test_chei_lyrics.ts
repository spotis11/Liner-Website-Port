// CHEI SUDAHLAH upstream lyrics test — verifies the service identity can
// reach Polaris Mono for the track the owner reported as "has lyrics".
// Run: set LINER_SERVICE_EMAIL/PASS (e.g. from .secrets/liner_service.env)
// then: npx tsx scripts/test_chei_lyrics.ts
import { signUpstreamRequest } from "../src/lib/upstreamSigner";

const UPSTREAM = "https://api.tryliner.fun";
const CLIENT_VERSION = "1.0.4-desktop";
const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) liner-desktop/0.2.12 Chrome/134.0.0.0 Electron/44.0.0 Safari/537.36";

function env(k: string): string {
  return process.env[k]?.trim() ?? "";
}

async function signedLogin(): Promise<string | null> {
  const email = env("LINER_SERVICE_EMAIL");
  const pass = env("LINER_SERVICE_PASS");
  if (!email || !pass) throw new Error("LINER_SERVICE_* not set");
  const body = JSON.stringify({ email, password: pass });
  const signed = signUpstreamRequest("POST", "/v1/auth/login", body);
  const res = await fetch(`${UPSTREAM}/v1/auth/login`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      "user-agent": UA,
      "x-client-version": CLIENT_VERSION,
      "x-platform": "web",
      ...signed,
    },
    body,
    redirect: "manual",
  });
  if (!res.ok) {
    console.log("login failed:", res.status, (await res.text()).slice(0, 120));
    return null;
  }
  const data = (await res.json()) as { accessToken?: string };
  return data.accessToken ?? null;
}

function signedGet(path: string, token: string): Promise<Response> {
  const signed = signUpstreamRequest("GET", path);
  return fetch(`${UPSTREAM}${path}`, {
    headers: {
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${token}`,
      "user-agent": UA,
      "x-client-version": CLIENT_VERSION,
      "x-platform": "web",
      ...signed,
    },
    redirect: "manual",
  });
}

function summarize(label: string, text: string) {
  const providers = [...new Set([...text.matchAll(/"provider":"([^"]+)"/g)].map((m) => m[1]))];
  const syncs = [...new Set([...text.matchAll(/"syncLevel":"([^"]+)"/g)].map((m) => m[1]))];
  console.log(`   ${label} providers: [${providers.join(", ")}] syncLevels: [${syncs.join(", ")}]`);
  const found = /"status":"found"/.test(text);
  const lines = (text.match(/"text":/g) ?? []).length;
  console.log(`   ${label} found: ${found} lyric-line fields: ${lines} bytes: ${text.length}`);
}

async function main() {
  const token = await signedLogin();
  if (!token) process.exit(1);
  console.log("service login: OK");

  // the owner-reported track: "CHEI SUDAHLAH" — ANGGA DERMAWAN (YouTube id
  // straight from the player's mintPoToken call, so no resolution needed)
  const id = "wQWH86fZrIo";
  const hint = `?title=${encodeURIComponent("CHEI SUDAHLAH")}&artist=${encodeURIComponent("ANGGA DERMAWAN")}`;
  const res = await signedGet(`/v1/tracks/${id}/lyrics${hint}`, token);
  console.log(`A. upstream lyrics for ${id}:`, res.status, res.headers.get("content-type"));
  const text = await res.text();
  summarize("A", text);
  // full body — small SSE, enough to see every provider event, no lyric dump
  console.log("   full body:", text.replace(/\n/g, " | ").slice(0, 1200));

  // B) upstream catalog search — the song may exist under a DIFFERENT
  //    YouTube id than the one the port plays
  for (const q of ["chei sudahlah", "sudahlah angga", "angga dermawan"]) {
    const b = await signedGet(`/v1/catalog/search?q=${encodeURIComponent(q)}&limit=10`, token);
    console.log(`B. catalog search "${q}":`, b.status);
    if (b.status !== 200) {
      console.log("   body:", (await b.text()).slice(0, 150));
      continue;
    }
    const search = (await b.json()) as { tracks?: Array<Record<string, unknown>> };
    const tracks = search.tracks ?? [];
    for (const t of tracks.slice(0, 6)) {
      console.log("   hit:", t.id, "|", t.title, "|", JSON.stringify(t.artists ?? t.artist ?? "").slice(0, 60));
    }
    // C) lyrics for the best title match, if any
    const hit = tracks.find((t) => String(t.title ?? "").toLowerCase().includes("sudahlah"));
    if (hit) {
      const c = await signedGet(`/v1/tracks/${encodeURIComponent(String(hit.id))}/lyrics?title=${encodeURIComponent(String(hit.title))}`, token);
      const cText = await c.text();
      summarize(`C(${String(hit.id)})`, cText);
    }
  }
}

main().catch((e) => {
  console.error("ERR", e);
  process.exit(1);
});

// One SDK client for the process, shared by the Liner AI routes (translate and
// word alignment). ZAI.create() pays connection/setup cost on every call;
// keeping the instance around turns repeat requests into a single model
// round-trip instead of setup + round-trip. Warmed at module load so the FIRST
// user request doesn't pay setup + round-trip either.
import ZAI from "z-ai-web-dev-sdk";

let zaiClient: Awaited<ReturnType<typeof ZAI.create>> | null = null;

export async function getZai() {
  if (!zaiClient) zaiClient = await ZAI.create();
  return zaiClient;
}

getZai().catch(() => {
  /* warmup is best-effort; the request path retries */
});

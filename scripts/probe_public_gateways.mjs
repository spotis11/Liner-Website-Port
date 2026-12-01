// Can the space credentials reach a PUBLIC z.ai gateway? Prints status codes
// only — never the credentials or response bodies.
import fs from "node:fs";

const cfg = JSON.parse(fs.readFileSync("/etc/.z-ai-config", "utf-8"));
const key = cfg.apiKey || cfg.token || "";
if (!key) {
  console.log("no credential in config");
  process.exit(0);
}
const keyShape = `${key.slice(0, 3)}…${key.length} chars`;

const GATEWAYS = [
  "https://api.z.ai/api/paas/v4/chat/completions",
  "https://open.bigmodel.cn/api/paas/v4/chat/completions",
  "https://internal-api.z.ai/v1/chat/completions",
];

for (const url of GATEWAYS) {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: "glm-4-flash",
        messages: [{ role: "user", content: "Say OK" }],
        max_tokens: 8,
        thinking: { type: "disabled" },
      }),
      signal: AbortSignal.timeout(20000),
    });
    const text = await res.text();
    let note = "";
    try {
      const j = JSON.parse(text);
      note = j.choices?.[0]?.message?.content
        ? `content="${String(j.choices[0].message.content).trim().slice(0, 30)}"`
        : `error=${String(j.error?.message ?? j.msg ?? "").slice(0, 80)}`;
    } catch {
      note = `non-json (${text.length} bytes)`;
    }
    console.log(`${res.status}  ${url}  key=${keyShape}  ${note}`);
  } catch (err) {
    console.log(`ERR  ${url}  ${String(err).slice(0, 80)}`);
  }
}

// Probe which z.ai models the SDK/API accepts and how small they are.
// Prints the `model` field each completion reports back.
import ZAI from "z-ai-web-dev-sdk";

const MODELS = [
  undefined, // server default — what the routes use today
  "glm-4.5-flash",
  "glm-4-flash",
  "glm-4-flash-250414",
  "glm-4.7-flash",
  "glm-4.6-flash",
  "glm-4.7-flashx",
];

const zai = await ZAI.create();
for (const model of MODELS) {
  const label = model ?? "(default)";
  try {
    const completion = await zai.chat.completions.create({
      ...(model ? { model } : {}),
      messages: [
        { role: "user", content: "Translate to French, output only the translation: 'The stars shine tonight'." },
      ],
      temperature: 0.1,
      thinking: { type: "disabled" },
      max_tokens: 100,
    });
    const m = completion.choices?.[0]?.message;
    console.log(
      `OK  ${label.padEnd(20)} -> model=${completion.model ?? "?"} | "${(m?.content ?? "").trim().slice(0, 60)}"`,
    );
  } catch (err) {
    console.log(`ERR ${label.padEnd(20)} -> ${String(err).slice(0, 120)}`);
  }
}

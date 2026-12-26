// Mock OpenAI-compatible chat-completions server for the local e2e test.
// Serves POST /v1/chat/completions with CORS (the custom provider calls it
// straight from the browser) and records every request for assertions.
import http from "node:http";

const requests = [];

const server = http.createServer((req, res) => {
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type, authorization",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    res.end();
    return;
  }
  if (req.url.startsWith("/__stats")) {
    res.writeHead(200, { "content-type": "application/json", ...cors });
    res.end(JSON.stringify({ requests }));
    return;
  }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    let parsed = {};
    try {
      parsed = JSON.parse(body || "{}");
    } catch {}
    const record = {
      url: req.url,
      method: req.method,
      authorization: req.headers.authorization ?? null,
      model: parsed.model ?? null,
      messageCount: Array.isArray(parsed.messages) ? parsed.messages.length : 0,
      systemRole: Array.isArray(parsed.messages)
        ? parsed.messages.some((m) => m.role === "system")
        : false,
      at: Date.now(),
    };
    requests.push(record);
    console.log("[mock-ai] request:", JSON.stringify(record));
    if (req.url.includes("/chat/completions") && req.method === "POST") {
      res.writeHead(200, { "content-type": "application/json", ...cors });
      res.end(
        JSON.stringify({
          id: "mock-cpl-1",
          choices: [
            {
              index: 0,
              message: {
                role: "assistant",
                content: JSON.stringify([
                  "MOCK TRANSLATED LINE ONE",
                  "MOCK TRANSLATED LINE TWO",
                ]),
              },
              finish_reason: "stop",
            },
          ],
        }),
      );
      return;
    }
    res.writeHead(404, cors);
    res.end(JSON.stringify({ error: { message: "not found" } }));
  });
});

server.listen(9911, "127.0.0.1", () => console.log("[mock-ai] listening on 9911"));

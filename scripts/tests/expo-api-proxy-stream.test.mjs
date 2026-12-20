import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";

test("iPhone preview proxy forwards SSE immediately, resumes by ID, and cancels closed streams", { timeout: 15000 }, async () => {
  let resumeId;
  let cancelled = false;
  const upstream = http.createServer((req, res) => {
    if (req.url === "/api/check") { res.writeHead(200, { "content-type": "application/json" }); res.end('{"unchanged":true}'); return; }
    resumeId = req.headers["last-event-id"];
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write('id: 43\nevent: ticket.hello\ndata: {"gap":true}\n\n');
    req.on("close", () => { cancelled = true; });
  });
  upstream.listen(0, "127.0.0.1"); await once(upstream, "listening");
  const reserve = http.createServer(); reserve.listen(0, "127.0.0.1"); await once(reserve, "listening");
  const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
  const child = spawn(process.execPath, [new URL("../expo-api-proxy.mjs", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")], { env: { ...process.env, EXPO_LOCAL_API_PROXY_PORT: String(port), EXPO_LOCAL_API_PROXY_TARGET: `http://127.0.0.1:${upstream.address().port}` }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    await Promise.race([once(child.stdout, "data"), once(child, "exit").then(() => { throw Error("Proxy exited before listening"); })]);
    const base = `http://127.0.0.1:${port}`;
    assert.deepEqual(await fetch(`${base}/api/check`).then(response => response.json()), { unchanged: true });
    const cors = await fetch(`${base}/api/tickets/events`, { method: "OPTIONS", headers: { Origin: "http://localhost:8081", "Access-Control-Request-Headers": "last-event-id" } });
    assert.match(cors.headers.get("access-control-allow-headers"), /last-event-id/);
    const controller = new AbortController();
    const response = await fetch(`${base}/api/tickets/events`, { headers: { "Last-Event-ID": "42" }, signal: controller.signal });
    const reader = response.body.getReader();
    const first = await reader.read();
    assert.match(new TextDecoder().decode(first.value), /event: ticket.hello/);
    assert.equal(resumeId, "42");
    await reader.cancel(); controller.abort();
    for (let retry = 0; retry < 40 && !cancelled; retry++) await new Promise(resolve => setTimeout(resolve, 25));
    assert.equal(cancelled, true);
  } finally {
    child.kill(); upstream.closeAllConnections(); await new Promise(resolve => upstream.close(resolve));
  }
});

// Lab 4, Task 3 - API and web server of the real-time DDoS dashboard.
//
//   GET    /api/overview          pipeline stages, flow counts, XDP counters
//   GET    /api/xdp               XDP packets per stats interval (passed / dropped)
//   GET    /api/captures          flows per capture file, by prediction
//   GET    /api/flows             classified flows, newest first (?limit, ?prediction, ?q, ?scope)
//   GET    /api/alerts            DDoS flows, newest first (?limit)
//   GET    /api/blocklist         blocked IPs and the block/unblock history
//   GET    /api/clients           normal-traffic requests per client
//   POST   /api/blocklist         { ip }        operator block
//   DELETE /api/blocklist/:ip                   operator unblock
//   POST   /api/replay            { ip, rows }  detection -> filter test
//
// Everything else is the built React app (PUBLIC_DIR).
import path from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { alerts, blocklist, captures, clients, flows, overview, xdpSeries } from "./data.js";
import { replay, requestBlock } from "./actions.js";
import type { ActionResult } from "../../shared/types.js";

const PORT = Number(process.env.PORT ?? 8080);
const PUBLIC_DIR = process.env.PUBLIC_DIR;

const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });

/** 202 accepted, 409 the cycle is not running, 400 invalid request. */
const status = (r: ActionResult) => (r.ok ? 202 : r.notRunning ? 409 : 400);

const clampLimit = (v: unknown, def: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), max) : def;
};

app.get("/api/health", async () => ({ ok: true }));
app.get("/api/overview", overview);
app.get("/api/xdp", xdpSeries);
app.get("/api/captures", captures);
app.get("/api/blocklist", blocklist);
app.get("/api/clients", clients);

app.get<{ Querystring: { limit?: string; prediction?: string; q?: string; scope?: string } }>(
  "/api/flows",
  async (req) => {
    const { prediction, q, scope } = req.query;
    let result = (await flows()).reverse();
    if (scope === "live") result = result.filter((f) => !f.source.startsWith("replay:"));
    if (scope === "replay") result = result.filter((f) => f.source.startsWith("replay:"));
    if (prediction === "BENIGN" || prediction === "DDoS") result = result.filter((f) => f.prediction === prediction);
    if (q) result = result.filter((f) => f.srcIp.includes(q) || f.dstIp.includes(q));
    return { total: result.length, flows: result.slice(0, clampLimit(req.query.limit, 200, 2000)) };
  },
);

app.get<{ Querystring: { limit?: string } }>("/api/alerts", async (req) =>
  (await alerts()).reverse().slice(0, clampLimit(req.query.limit, 50, 1000)),
);

app.post<{ Body: { ip?: string } }>("/api/blocklist", async (req, reply) => {
  const result = await requestBlock(String(req.body?.ip ?? ""), "block");
  return reply.code(status(result)).send(result);
});

app.delete<{ Params: { ip: string } }>("/api/blocklist/:ip", async (req, reply) => {
  const result = await requestBlock(req.params.ip, "unblock");
  return reply.code(status(result)).send(result);
});

app.post<{ Body: { ip?: string; rows?: number } }>("/api/replay", async (req, reply) => {
  const result = await replay(String(req.body?.ip ?? ""), Number(req.body?.rows ?? 20));
  return reply.code(status(result)).send(result);
});

if (PUBLIC_DIR) {
  await app.register(fastifyStatic, { root: path.resolve(PUBLIC_DIR) });
  // single-page app: unknown non-API paths get index.html
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith("/api/")
      ? reply.code(404).send({ ok: false, message: "not found" })
      : reply.sendFile("index.html"),
  );
}

await app.listen({ host: "0.0.0.0", port: PORT });

// Local server for development: serves public/ and runs the same handlers as the Vercel Functions, with the headers
// from vercel.json. Start with `npm run dev`; settings come from .env.local (see .env.example). The assessments are
// kept in the folder .lokaal-logboek/ (not in git), as on Vercel in the Blob store.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { makeClient } from "../lib/beoordeling.js";
import { handleAssess } from "../lib/handler.js";
import { handleLog, handleMarkings, handleMode, handlePart, handlePhoto, handleVerdict } from "../lib/logboek.js";
import { archive, folderBucket } from "../lib/opslag.js";

const root = fileURLToPath(new URL("../public/", import.meta.url));
const folder = fileURLToPath(new URL("../.lokaal-logboek/", import.meta.url));
const config = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));
const securityHeaders = Object.fromEntries(config.headers[0].headers.map((header) => [header.key, header.value]));
const port = Number(process.env.PORT ?? 4180);
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
const store = archive(folderBucket(folder));
const deps = { env: process.env, makeClient, store };

const ROUTES = {
  "POST /api/beoordeel": handleAssess,
  "GET /api/logboek": handleLog,
  "GET /api/foto": handlePhoto,
  "POST /api/oordeel": handleVerdict,
  "POST /api/stand": handleMode,
  "POST /api/deel": handlePart,
  "POST /api/plekken": handleMarkings,
};

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const handler = ROUTES[`${req.method} ${url.pathname}`];
  if (handler) {
    const headers = { "content-type": "application/json" };
    if (req.headers["x-toegangscode"] !== undefined) headers["x-toegangscode"] = req.headers["x-toegangscode"];
    const request = new Request(url, { method: req.method, headers, body: req.method === "POST" ? await body(req) : undefined });
    // The fake model answers at once. WACHT_MS=5000 npm run dev shows the waiting state as it will look with the real model.
    if (handler === handleAssess && process.env.WACHT_MS) await new Promise((resolve) => setTimeout(resolve, Number(process.env.WACHT_MS)));
    const response = await handler(request, deps);
    res.writeHead(response.status, { ...securityHeaders, ...Object.fromEntries(response.headers) });
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }
  const file = normalize(join(root, url.pathname === "/" ? "index.html" : url.pathname));
  if (!file.startsWith(root) || file.includes(`${sep}.`)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const content = await readFile(file);
    res.writeHead(200, { ...securityHeaders, "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
    res.end(content);
  } catch {
    res.writeHead(404, securityHeaders).end("Niet gevonden");
  }
});

server.listen(port, "127.0.0.1", () => {
  const model = process.env.DIJKWACHT_ANTHROPIC_KEY ? "Claude (API-sleutel gevonden)" : "nepmodel (geen API-sleutel)";
  const code = process.env.DIJKWACHT_TOEGANGSCODE ? "met toegangscode" : "zonder toegangscode";
  console.log(`Dijkwacht draait op http://localhost:${port} - ${model}, ${code}. Logboek in ${folder}`);
});

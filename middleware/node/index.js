#!/usr/bin/env node
// Middleware Node.js — liga as Edge Functions do Supabase ao servidor Hadoop.
//
//   node index.js serve                          inicia o backend HTTP (porta $PORT, 3000 por omissão)
//   node index.js run <catalog_id> [years|languages|all]   executa o pipeline uma vez (CLI)
//
// Endpoints do backend:
//   GET  /health
//   POST /pipeline/:catalogId        body opcional: {"kinds": ["years", "languages"]}
//   GET  /analysis/:catalogId/(years|languages)[/:key]   proxy para a Edge Function analysis
//
// Variáveis de ambiente:
//   API_URL            URL base das Edge Functions (por omissão o projeto Supabase)
//   HADOOP_SSH         utilizador@host do servidor Hadoop (vazio = Hadoop nesta máquina)
//   HADOOP_REMOTE_DIR  diretoria dos scripts no servidor Hadoop (por omissão ~/dsn)
import http from "node:http";
import { Hadoop } from "./hadoop.js";

const API_URL = (process.env.API_URL ?? "https://epbdqlphblgdgylowozv.supabase.co/functions/v1").replace(/\/$/, "");
const PORT = Number(process.env.PORT ?? 3000);
const KINDS = ["years", "languages"];

const hadoop = new Hadoop({ ssh: process.env.HADOOP_SSH ?? "", remoteDir: process.env.HADOOP_REMOTE_DIR ?? "dsn" });
const log = (...args) => console.log(new Date().toISOString(), ...args);

async function api(path, init = {}) {
  const res = await fetch(`${API_URL}${path}`, init);
  const body = await res.text();
  if (!res.ok) throw Object.assign(new Error(`${init.method ?? "GET"} ${path} -> ${res.status}: ${body}`), { status: res.status });
  return res.headers.get("content-type")?.includes("json") ? JSON.parse(body) : body;
}

/** Pipeline completo: catálogo (Supabase) -> MapReduce (Hadoop) -> resultados (Supabase). */
export async function runPipeline(catalogId, kinds = KINDS) {
  const started = Date.now();
  log(`[${catalogId}] a obter o catálogo em CSV`);
  const csv = await api(`/catalogs/${catalogId}?format=csv`);
  const books = csv.trim().split("\n").length - 1;
  log(`[${catalogId}] ${books} entradas`);

  await hadoop.syncScripts();

  const results = {};
  for (const kind of kinds) {
    log(`[${catalogId}] Hadoop: ${kind}`);
    const data = await hadoop.runJob(kind, catalogId, csv);
    log(`[${catalogId}] ${Object.keys(data).length} chaves; a enviar para /analysis/${catalogId}/${kind}`);
    await api(`/analysis/${catalogId}/${kind}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Source": "hadoop-node-middleware" },
      body: JSON.stringify(data),
    });
    results[kind] = data;
  }
  return { catalog_id: Number(catalogId), books, kinds, duration_ms: Date.now() - started, results };
}

// ---------- backend HTTP ----------

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

async function readBody(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error("JSON inválido"), { status: 400 });
  }
}

const running = new Set();

async function handle(req, res) {
  const url = new URL(req.url, "http://localhost");
  const seg = url.pathname.split("/").filter(Boolean);

  if (req.method === "GET" && url.pathname === "/health") {
    return send(res, 200, { status: "ok", api: API_URL, hadoop: hadoop.ssh || "local" });
  }

  if (req.method === "POST" && seg[0] === "pipeline" && seg.length === 2 && /^\d+$/.test(seg[1])) {
    const body = await readBody(req);
    const kinds = Array.isArray(body.kinds) ? body.kinds.filter((k) => KINDS.includes(k)) : KINDS;
    if (kinds.length === 0) return send(res, 400, { error: `kinds deve conter ${KINDS.join(" e/ou ")}` });
    if (running.has(seg[1])) return send(res, 409, { error: `Já existe um pipeline a correr para o catálogo ${seg[1]}` });

    running.add(seg[1]);
    try {
      return send(res, 200, await runPipeline(seg[1], kinds));
    } finally {
      running.delete(seg[1]);
    }
  }

  if (req.method === "GET" && seg[0] === "analysis" && seg.length >= 3) {
    return send(res, 200, await api(url.pathname));
  }

  send(res, 404, { error: "Rota não encontrada" });
}

function serve() {
  http
    .createServer((req, res) =>
      handle(req, res).catch((err) => {
        log("ERRO", err.message);
        send(res, err.status && err.status < 500 ? err.status : 502, { error: err.message });
      }))
    .listen(PORT, () => log(`Middleware em http://localhost:${PORT} (API: ${API_URL}, Hadoop: ${hadoop.ssh || "local"})`));
}

// ---------- CLI ----------

const [cmd, catalogId, which = "all"] = process.argv.slice(2);
if (cmd === "serve") {
  serve();
} else if (cmd === "run" && catalogId) {
  runPipeline(catalogId, which === "all" ? KINDS : [which])
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((err) => {
      console.error(err.message);
      process.exit(1);
    });
} else {
  console.log("Uso:\n  node index.js serve\n  node index.js run <catalog_id> [years|languages|all]");
  process.exit(cmd ? 1 : 0);
}

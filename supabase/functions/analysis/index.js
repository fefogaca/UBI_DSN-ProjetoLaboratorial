// Edge Function "analysis" — Análise dos catálogos (resultados produzidos pelo Hadoop).
//
//   GET    /analysis/:cid                       todos os resultados do catálogo
//   POST   /analysis/:cid/years                 recebe {"1980": 200, ...} (JSON) ou a saída do
//                                               Hadoop "1980\t200" (text/plain) e guarda-a
//   GET    /analysis/:cid/years                 contagens de todos os anos
//   GET    /analysis/:cid/years/:year           nº de livros emitidos nesse ano
//   POST   /analysis/:cid/languages             idem, por língua ({"en": 200, ...})
//   GET    /analysis/:cid/languages
//   GET    /analysis/:cid/languages/:lang       nº de livros nessa língua
//   DELETE /analysis/:cid/(years|languages)     apaga o resultado
//
// Por omissão o POST substitui o documento; com ?mode=merge soma as novas chaves às existentes.
import {
  badRequest, check, db, HttpError, json, notFound, parseCatalogId, routeSegments, serveApi,
} from "../_shared/http.js";

const KINDS = {
  years: { singular: "year", validKey: (k) => /^-?\d{1,4}$/.test(k) },
  languages: { singular: "language", validKey: (k) => /^[\p{L}][\p{L}\- ]{0,39}$/u.test(k) },
};

/** Aceita JSON {chave: n}, JSON [{year|language|key, count}] ou texto "chave\tn" por linha. */
async function parseCounts(req, kind) {
  const { singular, validKey } = KINDS[kind];
  const type = req.headers.get("content-type") ?? "";
  const raw = await req.text();
  let entries;

  if (type.includes("application/json")) {
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      throw badRequest("JSON inválido");
    }
    if (Array.isArray(body)) {
      entries = body.map((o) => [o[singular] ?? o.key, o.count ?? o.value]);
    } else if (body && typeof body === "object") {
      entries = Object.entries(body.data && typeof body.data === "object" ? body.data : body);
    } else {
      throw badRequest("Formato esperado: {\"chave\": contagem}");
    }
  } else {
    // Saída direta do Hadoop Streaming (part-00000): "chave<TAB>contagem"
    entries = raw.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.trim().split(/\t|\s+/));
  }

  const data = {};
  for (const [k, v] of entries) {
    const key = String(k ?? "").trim().toLowerCase();
    const count = Number(v);
    if (!validKey(key)) throw badRequest(`Chave inválida para ${kind}: "${k}"`);
    if (!Number.isInteger(count) || count < 0) throw badRequest(`Contagem inválida para "${k}": ${v}`);
    data[key] = (data[key] ?? 0) + count;
  }
  if (Object.keys(data).length === 0) throw badRequest("Não foram recebidos resultados");
  return data;
}

async function catalogExists(cid) {
  const { data, error } = await db().from("catalogs").select("id").eq("id", cid).maybeSingle();
  check(error);
  if (!data) throw notFound("Catálogo");
}

async function getResult(cid, kind) {
  const { data, error } = await db()
    .from("analysis_results").select("*").eq("catalog_id", cid).eq("kind", kind).maybeSingle();
  check(error);
  return data;
}

async function storeResult(req, cid, kind) {
  await catalogExists(cid);
  const incoming = await parseCounts(req, kind);
  const merge = new URL(req.url).searchParams.get("mode") === "merge";

  let data = incoming;
  if (merge) {
    const current = (await getResult(cid, kind))?.data ?? {};
    data = { ...current };
    for (const [k, v] of Object.entries(incoming)) data[k] = (data[k] ?? 0) + v;
  }

  const meta = {
    source: req.headers.get("x-source") ?? "hadoop",
    keys: Object.keys(data).length,
    total_books: Object.values(data).reduce((a, b) => a + b, 0),
    mode: merge ? "merge" : "replace",
  };
  const { data: saved, error } = await db()
    .from("analysis_results")
    .upsert({ catalog_id: cid, kind, data, meta, updated_at: new Date().toISOString() })
    .select()
    .single();
  check(error);
  return json(saved, 201);
}

function sortedData(kind, data) {
  const entries = Object.entries(data);
  entries.sort(kind === "years" ? (a, b) => Number(a[0]) - Number(b[0]) : (a, b) => b[1] - a[1]);
  return Object.fromEntries(entries);
}

async function readResult(cid, kind, key) {
  await catalogExists(cid);
  const result = await getResult(cid, kind);
  if (!result) throw new HttpError(404, `Ainda não existem resultados de ${kind} para o catálogo ${cid}`);

  if (key === undefined) return json({ ...result, data: sortedData(kind, result.data) });

  const k = decodeURIComponent(key).toLowerCase();
  const { singular } = KINDS[kind];
  return json({ catalog_id: cid, [singular]: k, count: result.data[k] ?? 0, updated_at: result.updated_at });
}

async function deleteResult(cid, kind) {
  const { data, error } = await db()
    .from("analysis_results").delete().eq("catalog_id", cid).eq("kind", kind).select("kind");
  check(error);
  if (data.length === 0) throw notFound("Resultado");
  return json({ deleted: true, catalog_id: cid, kind });
}

serveApi(async (req) => {
  const seg = routeSegments(req, "analysis");
  const m = req.method;
  if (seg.length === 0) throw badRequest("Indique o catálogo: /analysis/:cid/(years|languages)");

  const cid = parseCatalogId(seg[0]);

  if (seg.length === 1 && m === "GET") {
    await catalogExists(cid);
    const { data, error } = await db().from("analysis_results").select("*").eq("catalog_id", cid);
    check(error);
    return json({ catalog_id: cid, results: data.map((r) => ({ ...r, data: sortedData(r.kind, r.data) })) });
  }

  const kind = seg[1];
  if (!(kind in KINDS) || seg.length > 3) throw notFound("Rota");

  if (seg.length === 2) {
    if (m === "POST") return storeResult(req, cid, kind);
    if (m === "GET") return readResult(cid, kind);
    if (m === "DELETE") return deleteResult(cid, kind);
  } else if (m === "GET") {
    return readResult(cid, kind, seg[2]);
  }
  throw new HttpError(405, `Método ${m} não suportado nesta rota`);
});

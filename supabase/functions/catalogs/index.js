// Edge Function "catalogs" — Gestão dos catálogos e das respetivas entradas.
//
//   GET    /catalogs                          lista os catálogos (com nº de livros)
//   POST   /catalogs                          cria um catálogo {name, description?, books?[]}
//   GET    /catalogs/:cid                     obtém um catálogo (?format=csv exporta as entradas em CSV)
//   PUT    /catalogs/:cid                     atualiza nome/descrição
//   DELETE /catalogs/:cid                     remove o catálogo (e as entradas)
//   POST   /catalogs/:cid/import              importa um CSV (Content-Type: text/csv)
//   GET    /catalogs/:cid/books               lista entradas (?year=&language=&limit=&offset=)
//   POST   /catalogs/:cid/books               adiciona uma entrada ou uma lista de entradas
//   GET    /catalogs/:cid/books/:id           obtém uma entrada
//   PUT    /catalogs/:cid/books/:id           atualiza uma entrada
//   DELETE /catalogs/:cid/books/:id           remove uma entrada
import {
  badRequest, check, db, HttpError, json, notFound, parseCatalogId, readJson, routeSegments, serveApi, text,
} from "../_shared/http.js";
import { booksFromCsv, booksToCsv, normalizeBook } from "../_shared/books.js";

const CHUNK = 500;
const PAGE = 1000;
const BOOK_COLUMNS = "id, year, title, language, authors, created_at, updated_at";

// ---------- catálogos ----------

async function listCatalogs() {
  const { data, error } = await db()
    .from("catalogs")
    .select("id, name, description, created_at, updated_at, books(count)")
    .order("id");
  check(error);
  return json(data.map(({ books, ...c }) => ({ ...c, total_books: books[0]?.count ?? 0 })));
}

async function getCatalog(cid) {
  const { data, error } = await db().from("catalogs").select("*").eq("id", cid).single();
  check(error, "Catálogo");
  return data;
}

async function createCatalog(req) {
  const body = await readJson(req);
  const name = String(body.name ?? "").trim();
  if (!name) throw badRequest("Campo obrigatório em falta: name");

  const books = Array.isArray(body.books) ? dedupe(body.books.map((b) => normalizeBook(b))) : [];
  const { data, error } = await db()
    .from("catalogs")
    .insert({ name, description: body.description ?? null })
    .select()
    .single();
  check(error);

  const inserted = await upsertBooks(data.id, books);
  return json({ ...data, total_books: inserted }, 201);
}

async function updateCatalog(req, cid) {
  const body = await readJson(req);
  const patch = {};
  if ("name" in body) {
    patch.name = String(body.name ?? "").trim();
    if (!patch.name) throw badRequest("O nome não pode ser vazio");
  }
  if ("description" in body) patch.description = body.description;
  if (Object.keys(patch).length === 0) throw badRequest("Nada para atualizar (name, description)");

  const { data, error } = await db().from("catalogs").update(patch).eq("id", cid).select().single();
  check(error, "Catálogo");
  return json(data);
}

async function deleteCatalog(cid) {
  const { data, error } = await db().from("catalogs").delete().eq("id", cid).select("id");
  check(error);
  if (data.length === 0) throw notFound("Catálogo");
  return json({ deleted: true, catalog_id: cid });
}

/** Lê todas as entradas de um catálogo em páginas (o PostgREST limita a 1000 linhas por pedido). */
async function fetchAllBooks(cid) {
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db()
      .from("books")
      .select("id, year, title, language, authors")
      .eq("catalog_id", cid)
      .order("id")
      .range(from, from + PAGE - 1);
    check(error);
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

async function exportCsv(cid) {
  await getCatalog(cid);
  return text(booksToCsv(await fetchAllBooks(cid)), "text/csv");
}

// ---------- entradas (livros) ----------

async function upsertBooks(cid, books) {
  for (let i = 0; i < books.length; i += CHUNK) {
    const rows = books.slice(i, i + CHUNK).map((b) => ({ ...b, catalog_id: cid }));
    const { error } = await db().from("books").upsert(rows, { onConflict: "catalog_id,id" });
    check(error);
  }
  return books.length;
}

/** Remove ids repetidos dentro do mesmo lote (o último prevalece), senão o upsert falha. */
function dedupe(books) {
  return [...new Map(books.map((b) => [b.id, b])).values()];
}

async function importCsv(req, cid) {
  await getCatalog(cid);
  const books = dedupe(booksFromCsv(await req.text()));
  const total = await upsertBooks(cid, books);
  return json({ catalog_id: cid, imported: total }, 201);
}

/** Lê um parâmetro inteiro da query string, validando o intervalo. */
function intParam(params, name, fallback, min = -Infinity, max = Infinity) {
  if (!params.has(name)) return fallback;
  const value = Number(params.get(name));
  if (!Number.isInteger(value) || value < min || value > max) {
    throw badRequest(`Parâmetro ${name} inválido: ${params.get(name)}`);
  }
  return value;
}

async function listBooks(req, cid) {
  await getCatalog(cid);
  const params = new URL(req.url).searchParams;
  const limit = intParam(params, "limit", 100, 1, 1000);
  const offset = intParam(params, "offset", 0, 0);

  let query = db()
    .from("books")
    .select(BOOK_COLUMNS, { count: "exact" })
    .eq("catalog_id", cid)
    .order("id")
    .range(offset, offset + limit - 1);
  if (params.has("year")) query = query.eq("year", intParam(params, "year"));
  if (params.has("language")) {
    // Um livro pode ter várias línguas ("de; en"): procura a língua como elemento da lista
    const lang = params.get("language").toLowerCase().replace(/[^\p{L}-]/gu, "");
    if (!lang) throw badRequest("Parâmetro language inválido");
    query = query.filter("language", "imatch", `(^|[;,|] *)${lang}( *[;,|]|$)`);
  }
  if (params.has("title")) query = query.ilike("title", `%${params.get("title")}%`);

  const { data, error, count } = await query;
  check(error);
  return json({ catalog_id: cid, total: count, limit, offset, items: data });
}

async function addBooks(req, cid) {
  await getCatalog(cid);
  const body = await readJson(req);
  const list = Array.isArray(body) ? body : [body];
  if (list.length === 0) throw badRequest("Lista de entradas vazia");

  const books = dedupe(list.map((b) => normalizeBook(b)));
  if (books.length === 1) {
    const { data, error } = await db()
      .from("books")
      .insert({ ...books[0], catalog_id: cid })
      .select(BOOK_COLUMNS)
      .single();
    check(error);
    return json(data, 201);
  }
  return json({ catalog_id: cid, inserted: await upsertBooks(cid, books) }, 201);
}

async function getBook(cid, bid) {
  const { data, error } = await db()
    .from("books").select(BOOK_COLUMNS).eq("catalog_id", cid).eq("id", bid).single();
  check(error, "Livro");
  return json(data);
}

async function updateBook(req, cid, bid) {
  const { id: _ignored, ...patch } = normalizeBook(await readJson(req), { partial: true });
  if (Object.keys(patch).length === 0) throw badRequest("Nada para atualizar (year, title, language, authors)");

  const { data, error } = await db()
    .from("books").update(patch).eq("catalog_id", cid).eq("id", bid).select(BOOK_COLUMNS).single();
  check(error, "Livro");
  return json(data);
}

async function deleteBook(cid, bid) {
  const { data, error } = await db()
    .from("books").delete().eq("catalog_id", cid).eq("id", bid).select("id");
  check(error);
  if (data.length === 0) throw notFound("Livro");
  return json({ deleted: true, catalog_id: cid, id: bid });
}

// ---------- router ----------

serveApi(async (req) => {
  const seg = routeSegments(req, "catalogs");
  const m = req.method;

  if (seg.length === 0) {
    if (m === "GET") return listCatalogs();
    if (m === "POST") return createCatalog(req);
  } else {
    const cid = parseCatalogId(seg[0]);

    if (seg.length === 1) {
      if (m === "GET") {
        return new URL(req.url).searchParams.get("format") === "csv"
          ? exportCsv(cid)
          : json(await getCatalog(cid));
      }
      if (m === "PUT") return updateCatalog(req, cid);
      if (m === "DELETE") return deleteCatalog(cid);
    } else if (seg.length === 2 && seg[1] === "import") {
      if (m === "POST") return importCsv(req, cid);
    } else if (seg[1] === "books" && seg.length === 2) {
      if (m === "GET") return listBooks(req, cid);
      if (m === "POST") return addBooks(req, cid);
    } else if (seg[1] === "books" && seg.length === 3) {
      const bid = decodeURIComponent(seg[2]);
      if (m === "GET") return getBook(cid, bid);
      if (m === "PUT") return updateBook(req, cid, bid);
      if (m === "DELETE") return deleteBook(cid, bid);
    } else {
      throw notFound("Rota");
    }
  }
  throw new HttpError(405, `Método ${m} não suportado nesta rota`);
});

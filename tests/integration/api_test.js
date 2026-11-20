// Teste de integração ponta a ponta da API (Edge Functions + base de dados).
// Simula o Hadoop localmente (map | sort | reduce com os scripts Python reais).
//
//   API=http://127.0.0.1:54321/functions/v1 deno test --allow-net --allow-env --allow-run --allow-read tests/integration
//
// Cria um catálogo temporário e remove-o no fim.
import { assert, assertEquals } from "jsr:@std/assert@1";

const API = (Deno.env.get("API") ?? "http://127.0.0.1:54321/functions/v1").replace(/\/$/, "");
const HADOOP = decodeURIComponent(new URL("../../hadoop/", import.meta.url).pathname);

async function call(method, path, body, contentType = "application/json") {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: body === undefined ? {} : { "Content-Type": contentType },
    body: body === undefined ? undefined : contentType.includes("json") ? JSON.stringify(body) : body,
  });
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch { /* texto (CSV) */ }
  return { status: res.status, data };
}

async function python(script, input) {
  const p = new Deno.Command("python3", { args: [`${HADOOP}${script}`], stdin: "piped", stdout: "piped" }).spawn();
  const w = p.stdin.getWriter();
  await w.write(new TextEncoder().encode(input));
  await w.close();
  const { stdout, success } = await p.output();
  assert(success, `${script} falhou`);
  return new TextDecoder().decode(stdout);
}

async function mapReduce(mapper, csv) {
  const mapped = await python(mapper, csv);
  const sorted = mapped.split("\n").filter(Boolean).sort().join("\n") + "\n";
  return python("reducer.py", sorted);
}

const CSV = `id,year,title,language,authors
1,1980,"Hello, World",en,"Doe, John; Roe, Jane"
2,1980,Second,en,A
3,1871,"Quote ""x"" here",fr,B
4,,No year,,C
5,1871,Multi,"en; fr",D
`;

Deno.test("fluxo completo: catálogo -> CRUD -> MapReduce -> análise", async (t) => {
  const created = await call("POST", "/catalogs", { name: `ci-${Date.now()}`, description: "teste CI" });
  assertEquals(created.status, 201);
  const cid = created.data.id;

  try {
    await t.step("importa CSV", async () => {
      const r = await call("POST", `/catalogs/${cid}/import`, CSV, "text/csv");
      assertEquals(r.status, 201);
      assertEquals(r.data.imported, 5);
    });

    await t.step("lista e filtra entradas", async () => {
      const r = await call("GET", `/catalogs/${cid}/books?year=1871`);
      assertEquals(r.status, 200);
      assertEquals(r.data.total, 2);
      // O livro 5 tem "en; fr": tem de aparecer no filtro de cada uma das línguas
      assertEquals((await call("GET", `/catalogs/${cid}/books?language=fr`)).data.total, 2);
      assertEquals((await call("GET", `/catalogs/${cid}/books?language=en`)).data.total, 3);
      assertEquals((await call("GET", `/catalogs/${cid}/books?limit=-1`)).status, 400);
      assertEquals((await call("GET", `/catalogs/${cid}/books?year=abc`)).status, 400);
    });

    await t.step("criação de catálogo com entradas repetidas", async () => {
      const books = [{ id: "a", title: "Um" }, { id: "a", title: "Um (corrigido)" }];
      const r = await call("POST", "/catalogs", { name: `ci-dup-${Date.now()}`, books });
      assertEquals([r.status, r.data.total_books], [201, 1]);
      assertEquals((await call("DELETE", `/catalogs/${r.data.id}`)).status, 200);
    });

    await t.step("CRUD de uma entrada", async () => {
      const book = { id: "99", year: 1870, title: "Twenty Thousand Leagues", language: "fr", authors: ["Verne, Jules"] };
      assertEquals((await call("POST", `/catalogs/${cid}/books`, book)).status, 201);
      assertEquals((await call("POST", `/catalogs/${cid}/books`, book)).status, 409);
      const put = await call("PUT", `/catalogs/${cid}/books/99`, { year: 1869 });
      assertEquals([put.status, put.data.year], [200, 1869]);
      assertEquals((await call("GET", `/catalogs/${cid}/books/99`)).data.title, book.title);
      assertEquals((await call("DELETE", `/catalogs/${cid}/books/99`)).status, 200);
      assertEquals((await call("GET", `/catalogs/${cid}/books/99`)).status, 404);
    });

    await t.step("atualiza o catálogo", async () => {
      const r = await call("PUT", `/catalogs/${cid}`, { description: "atualizado" });
      assertEquals([r.status, r.data.description], [200, "atualizado"]);
    });

    await t.step("validação de dados", async () => {
      assertEquals((await call("POST", `/catalogs/${cid}/books`, { title: "sem id" })).status, 400);
      assertEquals((await call("GET", "/catalogs/abc")).status, 400);
      assertEquals((await call("GET", "/catalogs/999999999")).status, 404);
    });

    await t.step("MapReduce sobre o CSV exportado e POST dos resultados", async () => {
      const exported = await call("GET", `/catalogs/${cid}?format=csv`);
      assertEquals(exported.status, 200);

      const years = await mapReduce("mapper_year.py", exported.data);
      const r1 = await call("POST", `/analysis/${cid}/years`, years, "text/plain");
      assertEquals(r1.status, 201);
      assertEquals(r1.data.data, { 1871: 2, 1980: 2 });

      const languages = await mapReduce("mapper_language.py", exported.data);
      const r2 = await call("POST", `/analysis/${cid}/languages`, languages, "text/plain");
      assertEquals(r2.data.data, { en: 3, fr: 2, unknown: 1 });
    });

    await t.step("GET do nº de livros por ano e por língua", async () => {
      assertEquals((await call("GET", `/analysis/${cid}/years/1980`)).data.count, 2);
      assertEquals((await call("GET", `/analysis/${cid}/years/1500`)).data.count, 0);
      assertEquals((await call("GET", `/analysis/${cid}/languages/fr`)).data.count, 2);
      assertEquals((await call("GET", `/analysis/${cid}`)).data.results.length, 2);
    });

    await t.step("POST em modo merge e JSON", async () => {
      const r = await call("POST", `/analysis/${cid}/years?mode=merge`, { 1980: 1, 2000: 4 });
      assertEquals(r.data.data, { 1871: 2, 1980: 3, 2000: 4 });
      assertEquals((await call("POST", `/analysis/${cid}/years`, { abc: 1 })).status, 400);
    });
  } finally {
    assertEquals((await call("DELETE", `/catalogs/${cid}`)).status, 200);
    assertEquals((await call("GET", `/analysis/${cid}/years`)).status, 404);
  }
});

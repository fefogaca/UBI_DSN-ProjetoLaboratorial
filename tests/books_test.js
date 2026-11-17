// Testes unitários (Deno) da normalização de entradas e da conversão CSV <-> JSON.
import { assertEquals, assertThrows } from "jsr:@std/assert@1";
import { booksFromCsv, booksToCsv, normalizeBook } from "../supabase/functions/_shared/books.js";

Deno.test("normalizeBook normaliza ano, língua e autores", () => {
  assertEquals(
    normalizeBook({ id: 7, year: "1998-01-01", title: " T ", language: "EN", authors: "Doe, John; Roe, Jane" }),
    { id: "7", year: 1998, title: "T", language: "en", authors: ["Doe, John", "Roe, Jane"] },
  );
});

Deno.test("normalizeBook exige id e title", () => {
  assertThrows(() => normalizeBook({ title: "x" }));
  assertThrows(() => normalizeBook({ id: "1" }));
  assertThrows(() => normalizeBook([]));
});

Deno.test("normalizeBook rejeita ano inválido", () => {
  assertThrows(() => normalizeBook({ id: "1", title: "x", year: "abc" }));
});

Deno.test("normalizeBook parcial (PUT) só valida os campos enviados", () => {
  assertEquals(normalizeBook({ year: 1870 }, { partial: true }), { year: 1870 });
  assertThrows(() => normalizeBook({ title: "" }, { partial: true }));
});

Deno.test("booksFromCsv aceita cabeçalhos do formato Gutenberg", () => {
  const books = booksFromCsv('Text#,Issued,Title,Language,Authors\n12,1991-05-01,Alice,en,"Carroll, Lewis"\n');
  assertEquals(books, [{ id: "12", year: 1991, title: "Alice", language: "en", authors: ["Carroll, Lewis"] }]);
});

Deno.test("booksFromCsv falha sem as colunas obrigatórias", () => {
  assertThrows(() => booksFromCsv("foo,bar\n1,2\n"));
});

Deno.test("booksToCsv -> booksFromCsv é reversível e cada registo ocupa uma linha", () => {
  const books = [
    { id: "1", year: 1980, title: 'Hello, "World"\nnova linha', language: "en", authors: ["Doe, John", "Roe, Jane"] },
    { id: "2", year: null, title: "Sem ano", language: null, authors: [] },
  ];
  const csv = booksToCsv(books);
  assertEquals(csv.trim().split("\n").length, 3);
  assertEquals(booksFromCsv(csv), [
    { ...books[0], title: 'Hello, "World" nova linha' },
    { id: "2", year: null, title: "Sem ano", language: null, authors: [] },
  ]);
});

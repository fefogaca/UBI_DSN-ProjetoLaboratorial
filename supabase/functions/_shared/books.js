// Validação/normalização de entradas de catálogo e conversão CSV <-> JSON.
import { parse } from "jsr:@std/csv@1";
import { badRequest } from "./errors.js";

export const BOOK_FIELDS = ["id", "year", "title", "language", "authors"];

function toYear(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isInteger(value)) return value;
  const match = String(value).match(/\b(\d{4})\b/); // aceita "1998", "1998-01-01", ...
  if (!match) throw badRequest(`Ano inválido: ${value}`);
  return Number(match[1]);
}

function toAuthors(value) {
  if (value === null || value === undefined || value === "") return [];
  if (Array.isArray(value)) return value.map((a) => String(a).trim()).filter(Boolean);
  // Autores separados por ";" ou "|" (a vírgula faz parte de "Apelido, Nome")
  return String(value).split(/[;|]/).map((a) => a.trim()).filter(Boolean);
}

/**
 * Normaliza uma entrada. Com partial=true (PUT) só valida os campos presentes.
 */
export function normalizeBook(input, { partial = false } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw badRequest("Cada entrada deve ser um objeto JSON");
  }
  const out = {};
  if ("id" in input) out.id = String(input.id).trim();
  if ("year" in input) out.year = toYear(input.year);
  if ("title" in input) out.title = String(input.title ?? "").trim();
  if ("language" in input) out.language = input.language ? String(input.language).trim().toLowerCase() : null;
  if ("authors" in input) out.authors = toAuthors(input.authors);

  if (!partial) {
    if (!out.id) throw badRequest("Campo obrigatório em falta: id", input);
    if (!out.title) throw badRequest("Campo obrigatório em falta: title", input);
  } else if ("title" in out && !out.title) {
    throw badRequest("O título não pode ser vazio");
  }
  return out;
}

// Nomes de colunas aceites no CSV de importação (inclui o formato do catálogo do Projeto Gutenberg)
const HEADER_ALIASES = {
  id: ["id", "text#", "text", "book_id", "etext number"],
  year: ["year", "issued", "release_date", "date"],
  title: ["title"],
  language: ["language", "languages", "lang"],
  authors: ["authors", "author"],
};

/** Converte o texto CSV (com cabeçalho) numa lista de entradas normalizadas. */
export function booksFromCsv(csvText) {
  const rows = parse(csvText.replace(/^﻿/, ""), { skipFirstRow: true, lazyQuotes: true });
  if (rows.length === 0) return [];

  const headers = Object.keys(rows[0]);
  const column = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    column[field] = headers.find((h) => aliases.includes(h.trim().toLowerCase()));
  }
  if (!column.id || !column.title) {
    throw badRequest("O CSV tem de ter, pelo menos, as colunas id e title", { headers });
  }

  return rows.map((row, i) => {
    const raw = {};
    for (const field of BOOK_FIELDS) if (column[field]) raw[field] = row[column[field]];
    try {
      return normalizeBook(raw);
    } catch (err) {
      throw badRequest(`Linha ${i + 2} do CSV: ${err.message}`);
    }
  });
}

function csvField(value) {
  // Cada registo tem de ocupar exatamente uma linha (o Hadoop processa linha a linha)
  const s = String(value ?? "").replace(/[\r\n]+/g, " ");
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Converte entradas para CSV: id,year,title,language,authors (autores separados por "; "). */
export function booksToCsv(books) {
  const lines = [BOOK_FIELDS.join(",")];
  for (const b of books) {
    lines.push([b.id, b.year ?? "", b.title, b.language ?? "", (b.authors ?? []).join("; ")].map(csvField).join(","));
  }
  return lines.join("\n") + "\n";
}

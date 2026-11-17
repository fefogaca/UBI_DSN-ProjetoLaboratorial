// Utilitários partilhados pelas Edge Functions (respostas JSON, CORS, routing e cliente Supabase).
import { createClient } from "npm:@supabase/supabase-js@2";

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
};

export function json(body, status = 200) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

export function text(body, contentType = "text/plain", status = 200) {
  return new Response(body, {
    status,
    headers: { ...corsHeaders, "Content-Type": `${contentType}; charset=utf-8` },
  });
}

import { badRequest, HttpError, notFound } from "./errors.js";
export { badRequest, HttpError, notFound };

/** Lança HttpError a partir de um erro do PostgREST. */
export function check(error, notFoundWhat) {
  if (!error) return;
  if (error.code === "PGRST116" && notFoundWhat) throw notFound(notFoundWhat);
  if (error.code === "23505") throw new HttpError(409, "Registo duplicado", error.details);
  if (error.code === "23503") throw new HttpError(404, "Catálogo não encontrado", error.details);
  if (error.code === "23514" || error.code === "22P02") throw badRequest("Dados inválidos", error.message);
  throw new HttpError(500, error.message, error.details);
}

/**
 * Devolve os segmentos do caminho a seguir ao nome da função.
 * ex.: /functions/v1/catalogs/3/books/12 -> ["3", "books", "12"]
 */
export function routeSegments(req, functionName) {
  const parts = new URL(req.url).pathname.split("/").filter(Boolean);
  const idx = parts.indexOf(functionName);
  return idx === -1 ? parts : parts.slice(idx + 1);
}

export async function readJson(req) {
  try {
    return await req.json();
  } catch {
    throw badRequest("O corpo do pedido deve ser JSON válido");
  }
}

export function parseCatalogId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw badRequest(`Identificador de catálogo inválido: ${raw}`);
  return id;
}

let client;
export function db() {
  client ??= createClient(
    Deno.env.get("SUPABASE_URL"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    { auth: { persistSession: false } },
  );
  return client;
}

/** Envolve o handler com CORS e tratamento uniforme de erros. */
export function serveApi(handler) {
  Deno.serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    try {
      return await handler(req);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      return json({ error: err.message, details: err.details ?? undefined }, status);
    }
  });
}

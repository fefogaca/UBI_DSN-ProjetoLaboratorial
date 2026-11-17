import "@supabase/functions-js/edge-runtime.d.ts";

// Hello World (workshop Supabase 101): endpoint público, sem verificação de JWT
// (verify_jwt = false em config.toml).
Deno.serve(() => {
  return new Response("<h1>Hello World from Supabase!</h1>", {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
});

-- Projeto Laboratorial DSN — esquema da base de dados
--
-- catalogs          : catálogos de livros
-- books             : entradas de cada catálogo (id, year, title, language, authors)
-- analysis_results  : resultados do Hadoop guardados como documentos JSON
--                     (estilo NoSQL/Firestore: um documento por catálogo e tipo de análise)

create table if not exists public.catalogs (
  id          bigint generated always as identity primary key,
  name        text not null unique,
  description text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.books (
  catalog_id  bigint not null references public.catalogs(id) on delete cascade,
  id          text   not null,
  year        integer,
  title       text   not null,
  language    text,
  authors     jsonb  not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (catalog_id, id),
  constraint authors_is_array check (jsonb_typeof(authors) = 'array')
);

create index if not exists books_catalog_year_idx     on public.books (catalog_id, year);
create index if not exists books_catalog_language_idx on public.books (catalog_id, language);

create table if not exists public.analysis_results (
  catalog_id  bigint not null references public.catalogs(id) on delete cascade,
  kind        text   not null check (kind in ('years', 'languages')),
  data        jsonb  not null default '{}'::jsonb,   -- ex.: {"1980": 200, "1981": 153}
  meta        jsonb  not null default '{}'::jsonb,   -- info do job Hadoop (origem, nº de linhas, ...)
  updated_at  timestamptz not null default now(),
  primary key (catalog_id, kind),
  constraint data_is_object check (jsonb_typeof(data) = 'object')
);

-- Mantém updated_at atualizado
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists catalogs_touch on public.catalogs;
create trigger catalogs_touch before update on public.catalogs
  for each row execute function public.touch_updated_at();

drop trigger if exists books_touch on public.books;
create trigger books_touch before update on public.books
  for each row execute function public.touch_updated_at();

-- RLS ativo e sem políticas: só as Edge Functions (service role) acedem às tabelas.
-- O acesso público é feito exclusivamente através da API REST das funções.
alter table public.catalogs         enable row level security;
alter table public.books            enable row level security;
alter table public.analysis_results enable row level security;

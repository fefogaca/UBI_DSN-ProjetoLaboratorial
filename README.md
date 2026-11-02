# Projeto Laboratorial DSN

Serviços REST para gestão e análise de catálogos de livros do Projeto Gutenberg,
sobre Supabase (Edge Functions + Postgres), com processamento em Hadoop.

Enunciado e guia de Supabase em [`Material/`](Material/).

## Setup

Requisitos: Node.js e Docker (o Docker só é preciso para testar localmente).

```bash
npm install
npm run supabase -- --version
```

Ligar ao projeto Supabase existente (a `project-ref` está no painel, em
Settings → General):

```bash
npm run supabase -- login
npm run supabase -- link --project-ref <PROJECT_REF>
```

Chaves e passwords ficam num `.env` local, que está no `.gitignore`.

#!/usr/bin/env bash
# Cria o catálogo inicial e importa o books.csv.
#   ./seed.sh [caminho/books.csv] [nome do catálogo]
set -euo pipefail
source "$(dirname "$0")/config.sh"

CSV="${1:-$(dirname "$0")/../../data/books.csv}"
NAME="${2:-Projeto Gutenberg}"
OUT=/tmp/dsn_catalog.json

[[ -f "$CSV" ]] || { echo "Ficheiro não encontrado: $CSV" >&2; exit 1; }

echo ">> POST $API/catalogs"
CODE=$(curl -sS -o "$OUT" -w '%{http_code}' -X POST "$API/catalogs" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"$NAME\", \"description\": \"Catálogo inicial (books.csv)\"}")
cat "$OUT"; echo
if [[ "$CODE" != "201" ]]; then
  echo "Falha ao criar o catálogo (HTTP $CODE). Se já existe um catálogo «$NAME», use outro nome." >&2
  exit 1
fi

CID=$(grep -o '"id": *[0-9]*' "$OUT" | head -n1 | grep -o '[0-9]*')
[[ -n "$CID" ]] || { echo "Não foi possível obter o id do catálogo criado." >&2; exit 1; }

echo ">> POST $API/catalogs/$CID/import  ($CSV)"
curl -sS -f -X POST "$API/catalogs/$CID/import" \
  -H "Content-Type: text/csv" \
  --data-binary "@$CSV"
echo
echo "Catálogo criado com id=$CID"

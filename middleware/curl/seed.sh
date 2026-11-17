#!/usr/bin/env bash
# Cria o catálogo inicial e importa o books.csv.
#   ./seed.sh [caminho/books.csv] [nome do catálogo]
set -euo pipefail
source "$(dirname "$0")/config.sh"

CSV="${1:-$(dirname "$0")/../../data/books.csv}"
NAME="${2:-Projeto Gutenberg}"

echo ">> POST $API/catalogs"
curl -sS -X POST "$API/catalogs" \
  -H "Content-Type: application/json" \
  -d "{\"name\": \"$NAME\", \"description\": \"Catálogo inicial (books.csv)\"}" | tee /tmp/dsn_catalog.json
echo

CID=$(grep -o '"id": *[0-9]*' /tmp/dsn_catalog.json | head -n1 | grep -o '[0-9]*')
echo ">> POST $API/catalogs/$CID/import  ($CSV)"
curl -sS -X POST "$API/catalogs/$CID/import" \
  -H "Content-Type: text/csv" \
  --data-binary "@$CSV"
echo
echo "Catálogo criado com id=$CID"

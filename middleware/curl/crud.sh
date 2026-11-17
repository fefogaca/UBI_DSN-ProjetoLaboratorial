#!/usr/bin/env bash
# Demonstração da gestão de catálogos via HTTP POST/GET/PUT/DELETE (evidências para o relatório).
#   ./crud.sh <catalog_id>
set -uo pipefail
source "$(dirname "$0")/config.sh"
CID="${1:?Uso: crud.sh <catalog_id>}"

run() { echo; echo "\$ curl -X $1 $2"; shift 2; curl -sS "$@"; echo; }

run GET    "$API/catalogs"                       "$API/catalogs"
run GET    "$API/catalogs/$CID"                  "$API/catalogs/$CID"
run GET    "$API/catalogs/$CID/books?limit=3"    "$API/catalogs/$CID/books?limit=3"

run POST   "$API/catalogs/$CID/books" -X POST "$API/catalogs/$CID/books" \
  -H "Content-Type: application/json" \
  -d '{"id": "999999", "year": 1870, "title": "Twenty Thousand Leagues Under the Sea", "language": "fr", "authors": ["Verne, Jules"]}'

run GET    "$API/catalogs/$CID/books/999999"     "$API/catalogs/$CID/books/999999"

run PUT    "$API/catalogs/$CID/books/999999" -X PUT "$API/catalogs/$CID/books/999999" \
  -H "Content-Type: application/json" \
  -d '{"title": "Vingt mille lieues sous les mers", "year": 1869}'

run DELETE "$API/catalogs/$CID/books/999999" -X DELETE "$API/catalogs/$CID/books/999999"
run GET    "$API/catalogs/$CID/books/999999"     "$API/catalogs/$CID/books/999999"

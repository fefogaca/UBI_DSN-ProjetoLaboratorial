#!/usr/bin/env bash
# Middleware (versão mínima, apenas curl) — corre na máquina do Hadoop.
#   1. GET  /catalogs/:cid?format=csv           -> obtém o catálogo
#   2. Hadoop Streaming (years e languages)     -> processa o catálogo
#   3. POST /analysis/:cid/(years|languages)    -> envia os resultados para o Supabase
#
#   ./pipeline.sh <catalog_id> [years|languages|all]
set -euo pipefail
source "$(dirname "$0")/config.sh"

CID="${1:?Uso: pipeline.sh <catalog_id> [years|languages|all]}"
WHAT="${2:-all}"
CSV="/tmp/dsn_catalog_$CID.csv"

echo ">> GET $API/catalogs/$CID?format=csv"
curl -sS -f "$API/catalogs/$CID?format=csv" -o "$CSV"
echo "   $(($(wc -l < "$CSV") - 1)) entradas guardadas em $CSV"

for KIND in years languages; do
  [[ "$WHAT" == "all" || "$WHAT" == "$KIND" ]] || continue
  RESULT="/tmp/dsn_${KIND}_$CID.tsv"

  echo ">> Hadoop: $KIND"
  bash "$HADOOP_DIR/run_job.sh" "$KIND" "$CSV" "$CID" > "$RESULT"
  echo "   $(wc -l < "$RESULT") chaves distintas"

  echo ">> POST $API/analysis/$CID/$KIND"
  curl -sS -f -X POST "$API/analysis/$CID/$KIND" \
    -H "Content-Type: text/plain" \
    -H "X-Source: hadoop-curl" \
    --data-binary "@$RESULT" > /dev/null
  echo "   resultados guardados"
done

echo ">> Exemplo: GET $API/analysis/$CID/years/1980"
curl -sS "$API/analysis/$CID/years/1980"
echo

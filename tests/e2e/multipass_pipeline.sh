#!/usr/bin/env bash
# Teste ponta a ponta: API (Supabase) -> middleware Node.js na VM Multipass -> Hadoop -> API.
#
#   API=http://127.0.0.1:54321/functions/v1 ./tests/e2e/multipass_pipeline.sh
#
# Importa o books.csv num catálogo temporário, corre POST /pipeline/:id na VM e compara os
# resultados com os valores conhecidos do catálogo. O catálogo é apagado no fim.
set -euo pipefail

API="${API:?Indique o URL das Edge Functions em API}"
NAME="${VM_NAME:-dsn-hadoop}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CSV="${CSV:-$ROOT/data/books.csv}"

VM_IP="$(multipass info "$NAME" --format json | jq -r ".info[\"$NAME\"].ipv4[0]")"
MW="http://$VM_IP:3000"

fail() { echo "FALHOU: $*" >&2; exit 1; }
check() { [[ "$2" == "$3" ]] || fail "$1: esperado $3, obtido $2"; echo "ok  $1 = $2"; }

CID="$(curl -fsS -X POST "$API/catalogs" -H "Content-Type: application/json" \
  -d "{\"name\": \"e2e multipass $(date +%s)\"}" | jq -r .id)"
[[ "$CID" =~ ^[0-9]+$ ]] || fail "catálogo não criado"
trap 'curl -fsS -X DELETE "$API/catalogs/$CID" > /dev/null || true' EXIT
echo "catálogo temporário: $CID"

IMPORTED="$(curl -fsS -X POST "$API/catalogs/$CID/import" -H "Content-Type: text/csv" \
  --data-binary "@$CSV" | jq -r .imported)"
check "entradas importadas" "$IMPORTED" 72087

curl -fsS "$MW/health" | jq -c .
START=$SECONDS
curl -fsS -m 900 -X POST "$MW/pipeline/$CID" > /tmp/e2e_pipeline.json
echo "pipeline: $((SECONDS - START)) s"

years="$(curl -fsS "$API/analysis/$CID/years")"
langs="$(curl -fsS "$API/analysis/$CID/languages")"
check "chaves de ano"       "$(jq '.data | length' <<<"$years")" 42
check "soma dos anos"       "$(jq '[.data[]] | add' <<<"$years")" 72087
check "chaves de língua"    "$(jq '.data | length' <<<"$langs")" 68
check "soma das línguas"    "$(jq '[.data[]] | add' <<<"$langs")" 72292
check "GET ano 2004"        "$(curl -fsS "$API/analysis/$CID/years/2004" | jq .count)" 7118
check "GET língua en"       "$(curl -fsS "$API/analysis/$CID/languages/en" | jq .count)" 58188
check "GET ano 1980"        "$(curl -fsS "$API/analysis/$CID/years/1980" | jq .count)" 0
check "origem do resultado" "$(jq -r .meta.source <<<"$years")" hadoop-node-middleware
echo "Teste ponta a ponta concluído com sucesso."

#!/usr/bin/env bash
# Configuração comum aos scripts curl (middleware — versão mínima).
# Pode ser sobreposta com variáveis de ambiente, ex.: API=http://localhost:54321/functions/v1 ./pipeline.sh 1
API="${API:-https://epbdqlphblgdgylowozv.supabase.co/functions/v1}"
HADOOP_DIR="${HADOOP_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../../hadoop" && pwd)}"

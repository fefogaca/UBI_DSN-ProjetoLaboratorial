#!/usr/bin/env bash
# Executa um job MapReduce (Hadoop Streaming) sobre um catálogo em CSV.
#
#   ./run_job.sh <years|languages> <catalogo.csv> [catalog_id]
#
# Envia o CSV para o HDFS, corre o job e escreve o resultado ("chave<TAB>total") no stdout.
# Os logs do Hadoop vão para o stderr.
set -euo pipefail

KIND="${1:?Uso: run_job.sh <years|languages> <catalogo.csv> [catalog_id]}"
CSV="${2:?Indique o ficheiro CSV do catálogo}"
CID="${3:-0}"

# Em sessões SSH não interativas o ~/.bashrc não é carregado: definir valores por omissão.
# O JAVA_HOME é derivado do java instalado, para funcionar em amd64 (VM) e arm64 (Multipass em Mac M).
export JAVA_HOME="${JAVA_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")}"
export HADOOP_HOME="${HADOOP_HOME:-$HOME/hadoop}"
export PATH="$PATH:$HADOOP_HOME/bin:$HADOOP_HOME/sbin"

case "$KIND" in
  years)     MAPPER=mapper_year.py ;;
  languages) MAPPER=mapper_language.py ;;
  *) echo "Tipo inválido: $KIND (use years ou languages)" >&2; exit 1 ;;
esac

DIR="$(cd "$(dirname "$0")" && pwd)"
HDFS_BASE="/user/$(whoami)/dsn/catalog-$CID"
INPUT="$HDFS_BASE/input"
OUTPUT="$HDFS_BASE/output-$KIND"
JAR="$(ls "$HADOOP_HOME"/share/hadoop/tools/lib/hadoop-streaming-*.jar | head -n1)"

hdfs dfs -mkdir -p "$INPUT" >&2
hdfs dfs -put -f "$CSV" "$INPUT/catalog.csv" >&2
hdfs dfs -rm -r -f "$OUTPUT" >&2

hadoop jar "$JAR" \
  -files "$DIR/$MAPPER,$DIR/reducer.py" \
  -mapper "python3 $MAPPER" \
  -reducer "python3 reducer.py" \
  -input "$INPUT/catalog.csv" \
  -output "$OUTPUT" >&2

hdfs dfs -cat "$OUTPUT/part-*"

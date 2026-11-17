#!/usr/bin/env python3
"""Função de mapeamento (Hadoop Streaming) — livros emitidos por ano.

Entrada : linhas CSV do catálogo exportado pela API -> id,year,title,language,authors
Saída   : pares chave-valor "year<TAB>n", em que n é o nº de livros desse ano
          vistos por este mapper (agregação local, ao estilo de um combiner).
"""
import csv
import sys
from collections import Counter

YEAR_COLUMN = 1


def main():
    counts = Counter()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            fields = next(csv.reader([line]))
        except (csv.Error, StopIteration):
            continue  # linha mal formada: é ignorada
        if len(fields) <= YEAR_COLUMN or fields[0].strip().lower() == "id":
            continue  # cabeçalho ou linha incompleta
        year = fields[YEAR_COLUMN].strip()
        if year.lstrip("-").isdigit():
            counts[int(year)] += 1

    for year, n in counts.items():
        print(f"{year}\t{n}")


if __name__ == "__main__":
    main()

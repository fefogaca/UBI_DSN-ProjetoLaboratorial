#!/usr/bin/env python3
"""Função de mapeamento (Hadoop Streaming) — livros emitidos por língua.

Entrada : linhas CSV do catálogo exportado pela API -> id,year,title,language,authors
Saída   : pares chave-valor "language<TAB>n" (ex.: "en\t200").
          Um livro com várias línguas ("en; fr") conta para cada uma delas.
"""
import csv
import re
import sys
from collections import Counter

LANGUAGE_COLUMN = 3


def main():
    counts = Counter()
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            fields = next(csv.reader([line]))
        except (csv.Error, StopIteration):
            continue
        if len(fields) <= LANGUAGE_COLUMN or fields[0].strip().lower() == "id":
            continue
        languages = [l.strip().lower() for l in re.split(r"[;,|]", fields[LANGUAGE_COLUMN]) if l.strip()]
        for language in languages or ["unknown"]:
            counts[language] += 1

    for language, n in counts.items():
        print(f"{language}\t{n}")


if __name__ == "__main__":
    main()

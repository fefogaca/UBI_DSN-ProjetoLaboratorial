#!/usr/bin/env python3
"""Função de redução (Hadoop Streaming) — contagem e agrupamento por chave.

O Hadoop entrega os pares ordenados por chave (shuffle & sort), por isso basta
somar os valores consecutivos com a mesma chave. Serve para ano e para língua.
Saída: "chave<TAB>total" (ex.: "1980\t200").
"""
import sys


def main():
    current_key = None
    current_total = 0

    for line in sys.stdin:
        line = line.rstrip("\n")
        if not line:
            continue
        key, _, value = line.partition("\t")
        try:
            value = int(value)
        except ValueError:
            continue

        if key == current_key:
            current_total += value
        else:
            if current_key is not None:
                print(f"{current_key}\t{current_total}")
            current_key = key
            current_total = value

    if current_key is not None:
        print(f"{current_key}\t{current_total}")


if __name__ == "__main__":
    main()

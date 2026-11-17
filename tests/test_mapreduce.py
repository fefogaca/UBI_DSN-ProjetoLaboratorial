"""Testes das funções de mapeamento e redução (simulação local de map | sort | reduce)."""
import subprocess
import sys
import unittest
from pathlib import Path

HADOOP = Path(__file__).resolve().parent.parent / "hadoop"

CSV = """id,year,title,language,authors
1,1980,"Hello, World",en,"Doe, John; Roe, Jane"
2,1980,Second,en,A
3,1871,"Quote ""x"" here",fr,B
4,,No year,,C
5,1871,Multi,"en; fr",D
6,abc,Bad year,de,E
"""


def run(script, data):
    return subprocess.run([sys.executable, str(HADOOP / script)], input=data,
                          capture_output=True, text=True, check=True).stdout


def map_reduce(mapper, data):
    mapped = run(mapper, data)
    shuffled = "".join(sorted(mapped.splitlines(keepends=True)))
    reduced = run("reducer.py", shuffled)
    return {k: int(v) for k, v in (l.split("\t") for l in reduced.splitlines())}


class MapperYearTest(unittest.TestCase):
    def test_emite_pares_ano_contagem(self):
        out = run("mapper_year.py", CSV)
        pairs = dict(l.split("\t") for l in out.splitlines())
        self.assertEqual(pairs, {"1980": "2", "1871": "2"})

    def test_ignora_cabecalho_e_linhas_invalidas(self):
        self.assertEqual(run("mapper_year.py", "id,year,title\n\n,,\n"), "")


class MapperLanguageTest(unittest.TestCase):
    def test_conta_cada_lingua_e_desconhecidas(self):
        self.assertEqual(map_reduce("mapper_language.py", CSV), {"en": 3, "fr": 2, "de": 1, "unknown": 1})


class ReducerTest(unittest.TestCase):
    def test_soma_chaves_consecutivas(self):
        self.assertEqual(run("reducer.py", "1980\t2\n1980\t3\n1999\t1\n"), "1980\t5\n1999\t1\n")

    def test_ignora_valores_invalidos(self):
        self.assertEqual(run("reducer.py", "1980\tx\n1980\t1\n"), "1980\t1\n")

    def test_entrada_vazia(self):
        self.assertEqual(run("reducer.py", ""), "")


class PipelineTest(unittest.TestCase):
    def test_livros_por_ano(self):
        self.assertEqual(map_reduce("mapper_year.py", CSV), {"1871": 2, "1980": 2})

    def test_mappers_distribuidos_somam_corretamente(self):
        # Simula dois input splits: cada mapper agrega localmente e o reducer junta tudo
        lines = CSV.splitlines(keepends=True)
        split_a, split_b = "".join(lines[:3]), "".join(lines[3:])
        mapped = run("mapper_year.py", split_a) + run("mapper_year.py", split_b)
        reduced = run("reducer.py", "".join(sorted(mapped.splitlines(keepends=True))))
        self.assertEqual(reduced, "1871\t2\n1980\t2\n")


if __name__ == "__main__":
    unittest.main()

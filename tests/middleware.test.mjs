// Testes do middleware Node.js (node --test).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Hadoop, parseReducerOutput } from "../middleware/node/hadoop.js";

test("parseReducerOutput converte a saída do Hadoop num objeto", () => {
  assert.deepEqual(parseReducerOutput("1980\t200\n1871\t3\n\nlixo\nen\tx\n"), { 1980: 200, 1871: 3 });
});

test("Hadoop.exec corre comandos localmente e passa o stdin", async () => {
  const { stdout } = await new Hadoop().exec("tr a-z A-Z", { input: "dsn" });
  assert.equal(stdout, "DSN");
});

test("Hadoop.exec rejeita quando o comando falha", async () => {
  await assert.rejects(new Hadoop().exec("echo erro >&2; exit 3"), /código 3/);
});

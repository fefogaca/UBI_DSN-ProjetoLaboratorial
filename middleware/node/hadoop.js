// Execução de comandos no servidor Hadoop: localmente ou via SSH (HADOOP_SSH=utilizador@host).
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HADOOP_SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../hadoop");
const SCRIPTS = ["mapper_year.py", "mapper_language.py", "reducer.py", "run_job.sh"];

const quote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

export class Hadoop {
  /**
   * @param {object} opts
   * @param {string} [opts.ssh]       destino SSH (ex.: hadoop@192.168.64.5); vazio = execução local
   * @param {string} [opts.remoteDir] diretoria no servidor Hadoop onde ficam os scripts
   */
  constructor({ ssh = "", remoteDir = "dsn" } = {}) {
    this.ssh = ssh;
    this.dir = ssh ? remoteDir : HADOOP_SRC;
  }

  /** Corre um comando shell (no servidor Hadoop), opcionalmente com dados no stdin. */
  exec(command, { input } = {}) {
    const [cmd, args] = this.ssh
      ? ["ssh", ["-o", "BatchMode=yes", this.ssh, command]]
      : ["bash", ["-c", command]];

    return new Promise((resolve, reject) => {
      const child = spawn(cmd, args, { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) return resolve({ stdout, stderr });
        const tail = stderr.trim().split("\n").slice(-15).join("\n");
        reject(new Error(`Comando falhou (código ${code}): ${command}\n${tail}`));
      });
      // Se o processo terminar antes de ler o stdin (ex.: SSH recusado), a escrita dá EPIPE;
      // o erro real é reportado pelo código de saída no evento "close".
      child.stdin.on("error", () => {});
      child.stdin.end(input ?? "");
    });
  }

  /** Escreve um ficheiro no servidor Hadoop. */
  async writeFile(remotePath, content) {
    await this.exec(`mkdir -p "$(dirname ${quote(remotePath)})" && cat > ${quote(remotePath)}`, { input: content });
  }

  /** Copia os scripts MapReduce para o servidor (apenas no modo SSH). */
  async syncScripts() {
    if (!this.ssh) return;
    for (const name of SCRIPTS) {
      await this.writeFile(`${this.dir}/${name}`, await readFile(path.join(HADOOP_SRC, name)));
    }
    await this.exec(`chmod +x ${quote(this.dir)}/*.py ${quote(this.dir)}/*.sh`);
  }

  /** Envia o CSV, corre o job e devolve a saída do reducer como objeto {chave: total}. */
  async runJob(kind, catalogId, csv) {
    const csvPath = `/tmp/dsn_catalog_${catalogId}.csv`;
    await this.writeFile(csvPath, csv);
    const { stdout } = await this.exec(
      `bash ${quote(`${this.dir}/run_job.sh`)} ${quote(kind)} ${quote(csvPath)} ${quote(catalogId)}`,
    );
    return parseReducerOutput(stdout);
  }
}

export function parseReducerOutput(stdout) {
  const result = {};
  for (const line of stdout.split("\n")) {
    const [key, value] = line.trim().split("\t");
    if (key && value !== undefined && !Number.isNaN(Number(value))) result[key] = Number(value);
  }
  return result;
}

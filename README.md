![UBI](images/ubi-banner.png)

# Catálogos Gutenberg na Nuvem

[![CI](https://github.com/fefogaca/UBI_DSN-ProjetoLaboratorial/actions/workflows/ci.yml/badge.svg)](https://github.com/fefogaca/UBI_DSN-ProjetoLaboratorial/actions/workflows/ci.yml)
[![Deploy Supabase](https://github.com/fefogaca/UBI_DSN-ProjetoLaboratorial/actions/workflows/deploy.yml/badge.svg)](https://github.com/fefogaca/UBI_DSN-ProjetoLaboratorial/actions/workflows/deploy.yml)

Serviços REST para gestão e análise de catálogos de livros do [Projeto Gutenberg](https://www.gutenberg.org/). As **Edge Functions do Supabase** expõem a API e guardam os dados em Postgres; o **Hadoop** (MapReduce em Python) conta os livros emitidos por ano e por língua; um **middleware** (curl ou Node.js) liga os dois mundos, levando o catálogo da cloud para o HDFS e devolvendo os resultados à cloud.

## Contexto

Projeto Laboratorial da unidade curricular de **Desenvolvimento de Software para a Nuvem** — Informática Web, Móvel e na Nuvem, UBI 2026/2027.

O enunciado pede um conjunto de serviços REST, instalados numa cloud pública (Firebase ou Supabase), para gerir catálogos de livros e analisá-los com a framework Hadoop. Os requisitos cobertos:

**Obrigatórios**
- Gestão dos catálogos e das entradas (`id`, `year`, `title`, `language`, `authors`) via HTTP `POST` / `GET` / `PUT` / `DELETE`.
- Carregamento de um catálogo inicial a partir do `books.csv`.
- Função de análise que **recebe por `POST`** os resultados do Hadoop e os guarda na base de dados.
- Função de análise que **disponibiliza por `GET`** o número de livros emitidos num determinado ano.
- Servidor Hadoop (single node) com funções de **mapeamento** e **redução** em Python: pares `year → n` agrupados e contados (ex.: `{1980: 200}`).
- Middleware entre as funções de cloud e o Hadoop, implementado com comandos `curl`.

**Funcionalidades extra implementadas**
- Extracção das **línguas** e do número de livros por língua (ex.: `{"en": 200}`), com os respectivos serviços de `POST`/`GET`.
- Middleware implementado como **backend Node.js** (`POST /pipeline/:id`), sem dependências externas.
- Testes automáticos (unitários e de integração) e pipelines de **CI/CD** no GitHub Actions.

## Início rápido

```bash
git clone https://github.com/fefogaca/UBI_DSN-ProjetoLaboratorial.git
cd UBI_DSN-ProjetoLaboratorial
npm install                     # instala a Supabase CLI localmente
cp .env.example .env            # configuração do middleware Node.js
```

> [!NOTE]
> Requisitos: **Node.js ≥ 18**, **Docker** (para o Supabase local), **Deno 2** (testes) e **Python 3** (MapReduce). No servidor Hadoop basta o Python 3 e o `curl`; o Node.js só é necessário se o middleware correr lá.

### Supabase

```bash
npm run supabase login
npm run supabase link -- --project-ref epbdqlphblgdgylowozv
npm run supabase db push                  # cria as tabelas
npm run deploy                            # publica as Edge Functions catalogs e analysis
```

Para desenvolvimento local (API em `http://127.0.0.1:54321/functions/v1`):

```bash
npm run supabase start
npm run supabase functions serve
```

### Catálogo inicial

```bash
bash middleware/curl/seed.sh data/books.csv "Projeto Gutenberg"
```

O importador aceita os cabeçalhos `id,year,title,language,authors` e também o formato do catálogo oficial do Gutenberg (`Text#,Issued,Title,Language,Authors`). Autores separados por `;`.

### Hadoop + middleware

Terminal na VM Hadoop — **versão mínima (curl)**:
```bash
start-all.sh
bash middleware/curl/pipeline.sh 1        # 1 = id do catálogo
```

Terminal no portátil — **versão extra (Node.js)**, a falar com a VM por SSH:
```bash
npm run middleware                        # backend em http://localhost:3000
curl -X POST http://localhost:3000/pipeline/1
npm run pipeline -- 1                     # ou sem servidor, via CLI
```

> [!TIP]
> O middleware Node.js lê `HADOOP_SSH` do `.env`. Configura um alias em `~/.ssh/config` (com `ProxyJump`, se a VM estiver atrás de um jump host) e autentica por chave (`ssh-copy-id`), para não haver passwords no projecto. Sem `HADOOP_SSH`, os comandos Hadoop correm na própria máquina.

### VM Hadoop local com Multipass

O ficheiro [`infra/multipass/cloud-init.yaml`](infra/multipass/cloud-init.yaml) cria, a partir de uma imagem limpa do Ubuntu 24.04, uma VM igual à do servidor: JDK 11, utilizador `hadoop`, Hadoop 3.3.4 configurado como no Módulo 3, HDFS formatado e os serviços `hadoop` e `dsn-middleware` no systemd. Funciona em macOS (Intel e Apple Silicon), Linux e Windows.

```bash
brew install --cask multipass            # Windows/Linux: https://multipass.run/install
./infra/multipass/launch.sh              # cria a VM (~10 min na 1.ª vez), copia o código e arranca tudo
./infra/multipass/launch.sh status       # serviços, IP e /health do middleware
```

O script mostra o IP da VM (ex.: `192.168.64.5`). A partir daí, no portátil:

```bash
VM=$(multipass info dsn-hadoop --format json | jq -r '.info["dsn-hadoop"].ipv4[0]')
curl http://$VM:3000/health
curl -X POST http://$VM:3000/pipeline/4                   # corre o MapReduce sobre o catálogo 4
curl https://epbdqlphblgdgylowozv.supabase.co/functions/v1/analysis/4/years/2004
```

Outros comandos: `launch.sh sync` (copia de novo `hadoop/` e `middleware/` depois de alterações), `launch.sh shell` (shell como `hadoop`, com `hdfs`, `jps`, `start-all.sh`…), `multipass stop dsn-hadoop` / `multipass start dsn-hadoop` e `launch.sh delete`. As interfaces web do HDFS e do YARN ficam em `http://$VM:9870` e `http://$VM:8088`.

<details>
<summary>Windows (PowerShell)</summary>

```powershell
multipass launch 24.04 --name dsn-hadoop --cpus 2 --memory 4G --disk 20G --cloud-init infra\multipass\cloud-init.yaml --timeout 1800
multipass exec dsn-hadoop -- cloud-init status --wait
tar -czf dsn-code.tgz --exclude node_modules hadoop middleware
multipass transfer dsn-code.tgz dsn-hadoop:/tmp/dsn-code.tgz
multipass exec dsn-hadoop -- sudo -u hadoop bash -c "mkdir -p ~/dsn && tar -xzf /tmp/dsn-code.tgz -C ~/dsn && chmod +x ~/dsn/hadoop/*.sh ~/dsn/hadoop/*.py ~/dsn/middleware/curl/*.sh"
multipass exec dsn-hadoop -- sudo systemctl restart dsn-middleware
multipass list                                             # IP da VM
```
</details>

## Referência da API

Base: `https://epbdqlphblgdgylowozv.supabase.co/functions/v1`

> [!IMPORTANT]
> As funções estão publicadas com `verify_jwt = false` para poderem ser usadas directamente com `curl`, como pede o enunciado. As tabelas têm RLS activo e sem políticas: só as Edge Functions (service role) lhes acedem.

### Gestão dos catálogos — `catalogs`

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/catalogs` | Lista os catálogos (com nº de livros) |
| `POST` | `/catalogs` | Cria um catálogo `{name, description?, books?[]}` |
| `GET` | `/catalogs/:cid` | Obtém um catálogo · `?format=csv` exporta as entradas |
| `PUT` | `/catalogs/:cid` | Actualiza nome/descrição |
| `DELETE` | `/catalogs/:cid` | Remove o catálogo e as entradas |
| `POST` | `/catalogs/:cid/import` | Importa um CSV (`Content-Type: text/csv`) |
| `GET` | `/catalogs/:cid/books` | Lista entradas · filtros `year`, `language`, `title`, `limit`, `offset` |
| `POST` | `/catalogs/:cid/books` | Adiciona uma entrada ou uma lista |
| `GET` `PUT` `DELETE` | `/catalogs/:cid/books/:id` | Entrada individual |

### Análise dos catálogos — `analysis`

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/analysis/:cid/years` | Guarda `{"1980": 200}` ou a saída do Hadoop (`1980\t200`) · `?mode=merge` soma |
| `GET` | `/analysis/:cid/years` | Contagens de todos os anos |
| `GET` | `/analysis/:cid/years/:year` | Nº de livros emitidos nesse ano |
| `POST` `GET` | `/analysis/:cid/languages[/:lang]` | O mesmo, por língua |
| `GET` | `/analysis/:cid` | Todos os resultados do catálogo |
| `DELETE` | `/analysis/:cid/(years\|languages)` | Apaga um resultado |

### Exemplos

**Adicionar uma entrada:**
```bash
curl -X POST $API/catalogs/1/books \
  -H "Content-Type: application/json" \
  -d '{"id": "164", "year": 1870, "title": "Twenty Thousand Leagues Under the Sea", "language": "en", "authors": ["Verne, Jules"]}'
```

**Actualizar e remover:**
```bash
curl -X PUT    $API/catalogs/1/books/164 -H "Content-Type: application/json" -d '{"year": 1869}'
curl -X DELETE $API/catalogs/1/books/164
```

**Enviar os resultados do Hadoop e consultar:**
```bash
hdfs dfs -cat /user/hadoop/dsn/catalog-1/output-years/part-* | \
  curl -X POST $API/analysis/1/years -H "Content-Type: text/plain" --data-binary @-

curl $API/analysis/1/years/1980
# {"catalog_id": 1, "year": "1980", "count": 200, ...}
```

## Arquitectura do sistema

![Diagrama do sistema](images/arquitetura.svg)

O fluxo corre em três fases: **gestão → processamento → análise**. Os catálogos entram na cloud pela função `catalogs`. O middleware exporta o catálogo em CSV (`GET ?format=csv`), envia-o para o HDFS e lança dois jobs de Hadoop Streaming: `mapper_year.py` e `mapper_language.py` emitem pares `chave\tn` (com agregação local, ao estilo de um *combiner*), o *shuffle & sort* agrupa por chave e o `reducer.py` soma. O resultado volta à cloud por `POST` na função `analysis`, que o guarda como documento JSON em `analysis_results` (o equivalente a um documento Firestore), e fica disponível por `GET`.

## Testes e CI/CD

| Workflow | Quando | O que faz |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | push / PR em `dev` e `main` | Lint (Deno, ShellCheck, Python, Node) · testes unitários · integração com Supabase local |
| [`deploy.yml`](.github/workflows/deploy.yml) | push em `main` | `db push` + deploy das Edge Functions + smoke test em produção |

> [!NOTE]
> O deploy precisa dos secrets `SUPABASE_ACCESS_TOKEN` e `SUPABASE_DB_PASSWORD` no repositório. Sem eles, o workflow termina com um aviso e não falha.

Correr localmente:
```bash
python3 -m unittest discover -s tests -v       # MapReduce (map | sort | reduce)
node --test tests/middleware.test.mjs          # middleware Node.js
deno task test                                 # normalização e CSV das Edge Functions
deno task test:integration                     # API completa (requer supabase start + functions serve)
```

O teste de integração cria um catálogo temporário, percorre todo o CRUD, exporta o CSV, corre os mappers e o reducer reais sobre ele, envia os resultados para a API e confirma as contagens, apagando tudo no fim.

## Estrutura do código

| Módulo | Responsabilidade |
|---|---|
| `supabase/functions/catalogs` | API de gestão: CRUD de catálogos e entradas, importação e exportação CSV |
| `supabase/functions/analysis` | API de análise: recepção (`POST`) e consulta (`GET`) dos resultados por ano e língua |
| `supabase/functions/_shared` | Routing, respostas JSON/CORS, erros HTTP, validação e conversão CSV |
| `supabase/migrations` | Esquema: `catalogs`, `books`, `analysis_results` (JSONB), triggers e RLS |
| `hadoop/mapper_year.py` | Mapeamento: linha CSV → `year\tn` |
| `hadoop/mapper_language.py` | Mapeamento: linha CSV → `language\tn` (livros multilíngua contam em cada língua) |
| `hadoop/reducer.py` | Redução: soma dos valores por chave |
| `hadoop/run_job.sh` | Envia o CSV para o HDFS e corre o job de Hadoop Streaming |
| `middleware/curl` | Middleware mínimo: `seed.sh`, `crud.sh`, `pipeline.sh` |
| `middleware/node` | Middleware extra: backend HTTP + CLI, execução local ou via SSH |
| `infra/multipass` | `cloud-init.yaml` da VM Hadoop e `launch.sh` para a criar e gerir com o Multipass |
| `tests/` | Testes unitários (Python, Node, Deno) e de integração |

## Autores

[Felipe Dourado](https://github.com/fefogaca) · [João Maravilhoso](https://github.com/joaomaravilhoso7) · [Tiago Pereira](https://github.com/TiagoPereira001)  
UBI — Universidade da Beira Interior, Desenvolvimento de Software para a Nuvem 2026/2027

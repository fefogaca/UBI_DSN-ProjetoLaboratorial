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
- Servidor Hadoop **reproduzível**: um `cloud-init` cria a VM completa com o Multipass em ~7 min (macOS, Windows e Linux).
- Testes automáticos (unitários, integração e ponta a ponta numa VM Multipass) e pipelines de **CI/CD** no GitHub Actions.

## Início rápido

```bash
git clone https://github.com/fefogaca/UBI_DSN-ProjetoLaboratorial.git
cd UBI_DSN-ProjetoLaboratorial
npm install                     # instala a Supabase CLI localmente
cp .env.example .env            # configuração do middleware Node.js
```

> [!NOTE]
> Requisitos: **Node.js ≥ 18**, **Docker** (para o Supabase local), **Deno 2** (testes) e **Python 3** (MapReduce). Para o servidor Hadoop basta o **Multipass**: a VM traz Java, Hadoop, Python e Node.js já instalados.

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

### Servidor Hadoop (VM com Multipass)

Usámos dois ambientes para o Hadoop:

- **VM partilhada** (Ubuntu 24.04, 2 vCPU, 2 GB), num servidor Proxmox pessoal de um dos elementos, para a equipa testar no mesmo ambiente. Cada colega tinha um perfil WireGuard próprio, com acesso apenas a essa VM. Foi apagada no fim, porque a rede *eduroam* da UBI não deixa chegar a VMs alojadas em centros de dados.
- **VM local com o [Multipass](https://canonical.com/multipass)**, usada no desenvolvimento individual e na demonstração. É criada pelo ficheiro [`infra/multipass/cloud-init.yaml`](infra/multipass/cloud-init.yaml), que repete os passos do Módulo 3 sem intervenção manual.

**Porquê o Multipass.** O Módulo 3 sugere descarregar a ISO do Ubuntu Server e instalá-la à mão no VirtualBox ou no VMware. O Multipass é a ferramenta da Canonical (a empresa do Ubuntu) para criar VMs a partir das imagens *cloud* oficiais. A imagem já vem instalada, a VM recebe logo um IP acessível a partir do portátil e o SSH funciona sem configurar a rede. Com o `cloud-init`, a mesma VM fica pronta em cerca de 7 minutos, igual em macOS (Intel e Apple Silicon), Windows e Linux.

**O que o `cloud-init` deixa configurado:**

| | |
|---|---|
| Sistema | Ubuntu 24.04 LTS, 2 vCPU, 4 GB de RAM, 20 GB de disco, hostname `dsn-hadoop` |
| Utilizador | `hadoop`, password `1234` (como no Módulo 3), grupo `sudo` |
| SSH | activo, com login por password e chave sem password para o próprio host |
| Hadoop | 3.3.4 em `~/hadoop`, JDK 11, `core/hdfs/mapred/yarn-site.xml` do Módulo 3, HDFS formatado |
| Serviços | `hadoop` (HDFS + YARN) e `dsn-middleware` (Node.js, porta 3000), ambos no arranque |
| Código | `hadoop/` e `middleware/` em `~/dsn`, copiados pelo script de arranque |

> [!WARNING]
> A password `1234` e o SSH por password servem apenas para uma VM local de testes. Não uses esta configuração numa máquina exposta à Internet.

**1. Instalar o Multipass**

| Sistema | Instalação |
|---|---|
| macOS | `brew install --cask multipass` (ou o instalador em canonical.com/multipass) |
| Windows | instalador em [canonical.com/multipass/install](https://canonical.com/multipass/install), ver o tutorial abaixo |
| Linux | `sudo snap install multipass` |

**2. Criar a VM** (na raiz do repositório)

```bash
./infra/multipass/launch.sh              # macOS / Linux
```

No Windows não há script: os passos estão no tutorial abaixo. O script cria a VM, espera pelo `cloud-init`, copia o código e termina com o resumo:

```
VM dsn-hadoop pronta.
  SSH:          ssh hadoop@192.168.252.3   (password 1234)
  Middleware:   http://192.168.252.3:3000   (POST /pipeline/<id>)
  HDFS (UI):    http://192.168.252.3:9870
  YARN (UI):    http://192.168.252.3:8088
```

<details>
<summary><b>Tutorial para Windows (passo a passo)</b></summary>

Guia oficial: [Install Multipass (Windows)](https://canonical.com/multipass/docs/install-multipass) e [Tutorial](https://canonical.com/multipass/docs/tutorial).

1. **Virtualização.** O Multipass usa o Hyper-V no Windows 10/11 Pro, Enterprise ou Education. No Windows Home instala primeiro o [VirtualBox](https://www.virtualbox.org/wiki/Downloads). Confirma na BIOS/UEFI que a virtualização (Intel VT-x ou AMD-V) está ligada.
2. **Instalar.** Descarrega o instalador em [canonical.com/multipass/install](https://canonical.com/multipass/install), corre-o e escolhe Hyper-V ou VirtualBox quando perguntar. Reinicia se o instalador pedir.
3. **Confirmar.** Abre o PowerShell e corre `multipass version`. Se aparecerem as versões de `multipass` e `multipassd`, está pronto.
4. **Criar a VM.** No PowerShell, dentro da pasta do repositório:
   ```powershell
   multipass launch 24.04 --name dsn-hadoop --cpus 2 --memory 4G --disk 20G --cloud-init infra\multipass\cloud-init.yaml --timeout 1800
   multipass exec dsn-hadoop -- cloud-init status --wait
   ```
   O segundo comando termina com `status: done` (demora alguns minutos, porque descarrega o Hadoop).
5. **Copiar o código e arrancar o middleware** (o `tar` já vem com o Windows 10/11):
   ```powershell
   tar -czf dsn-code.tgz hadoop middleware
   multipass transfer dsn-code.tgz dsn-hadoop:/tmp/dsn-code.tgz
   multipass exec dsn-hadoop -- sudo -u hadoop bash -c "mkdir -p ~/dsn && tar -xzf /tmp/dsn-code.tgz -C ~/dsn && chmod +x ~/dsn/hadoop/*.sh ~/dsn/hadoop/*.py ~/dsn/middleware/curl/*.sh"
   multipass exec dsn-hadoop -- sudo systemctl restart dsn-middleware
   ```
6. **Ver o IP** com `multipass list` e testar: `curl.exe http://<IP>:3000/health` e `ssh hadoop@<IP>` (password `1234`).

Depois de alterar `hadoop/` ou `middleware/`, repete o passo 5. Para desligar ou apagar: `multipass stop dsn-hadoop`, `multipass delete --purge dsn-hadoop`.
</details>

**3. Usar**

```bash
ssh hadoop@<IP>                                    # password 1234; hdfs, jps, start-all.sh…
curl -X POST http://<IP>:3000/pipeline/4           # middleware Node.js: catálogo 4 → Hadoop → Supabase
ssh hadoop@<IP> 'bash ~/dsn/middleware/curl/pipeline.sh 4'   # middleware mínimo (curl), na VM
```

| Comando | O que faz |
|---|---|
| `launch.sh status` | estado dos serviços, processos Java e `/health` do middleware |
| `launch.sh sync` | volta a copiar `hadoop/` e `middleware/` depois de alterações |
| `launch.sh shell` | shell como `hadoop` sem SSH |
| `multipass stop dsn-hadoop` / `multipass start dsn-hadoop` | desligar e ligar (os serviços arrancam sozinhos) |
| `launch.sh delete` | apagar a VM |

Variáveis opcionais: `VM_MEMORY=3G` (portáteis com 8 GB), `VM_CPUS`, `VM_DISK` e `API_URL` (para usar um Supabase local em vez da produção).

### Middleware

Versão **mínima (curl)**, num terminal da VM:
```bash
bash ~/dsn/middleware/curl/pipeline.sh 4        # 4 = id do catálogo
```

Versão **extra (Node.js)**: já corre na VM como serviço (`POST http://<IP>:3000/pipeline/:id`). Também pode correr no portátil e falar com a VM por SSH:
```bash
HADOOP_SSH=hadoop@<IP> npm run middleware        # backend em http://localhost:3000
curl -X POST http://localhost:3000/pipeline/4
npm run pipeline -- 4                            # ou sem servidor, via CLI
```

> [!TIP]
> No modo SSH o middleware usa `BatchMode`, por isso precisa de chave: `ssh-copy-id hadoop@<IP>` (password `1234`). A configuração fica no `.env` (`HADOOP_SSH`, `API_URL`, `PORT`), que não é versionado.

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
| [`ci.yml`](.github/workflows/ci.yml) | push / PR em `dev` e `main` | Lint (Deno, ShellCheck, Python, Node, esquema do `cloud-init`) · testes unitários · integração com Supabase local · ponta a ponta numa VM Multipass |
| [`deploy.yml`](.github/workflows/deploy.yml) | push em `main` | `db push` + deploy das Edge Functions + smoke test em produção |
| [`keepalive.yml`](.github/workflows/keepalive.yml) | segundas e quintas, 08:00 UTC | consulta a API para o plano gratuito do Supabase não pausar o projecto |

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

O job **ponta a ponta** corre num runner Linux com KVM: instala o Multipass, cria a VM com o mesmo `cloud-init`, confirma o login SSH `hadoop`/`1234`, aponta o middleware para o Supabase local e corre [`tests/e2e/multipass_pipeline.sh`](tests/e2e/multipass_pipeline.sh). O script importa o `books.csv` (72 087 entradas), chama `POST /pipeline/:id` na VM e confirma 42 anos (soma 72 087), 68 línguas (soma 72 292), `2004 → 7118` e `en → 58188`. Para o correr localmente com a VM criada:

```bash
API=http://127.0.0.1:54321/functions/v1 ./tests/e2e/multipass_pipeline.sh   # com API_URL do launch.sh a apontar para o mesmo Supabase
```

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
| `tests/` | Testes unitários (Python, Node, Deno), de integração e ponta a ponta (`tests/e2e`) |
| `Relatório/` | Relatório técnico em LaTeX (formato IEEE) |
| `Apresentação/` | Slides da defesa em Beamer (`Slides.pdf`) |

## Autores

[Felipe Dourado](https://github.com/fefogaca) · [João Maravilhoso](https://github.com/joaomaravilhoso7) · [Tiago Pereira](https://github.com/TiagoPereira001)  
UBI — Universidade da Beira Interior, Desenvolvimento de Software para a Nuvem 2026/2027

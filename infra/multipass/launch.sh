#!/usr/bin/env bash
# Cria e gere a VM Hadoop local do projeto com o Multipass (macOS / Linux).
#
#   ./infra/multipass/launch.sh            cria a VM (≈7 min na 1.ª vez), copia o código e arranca tudo
#   ./infra/multipass/launch.sh sync       volta a copiar hadoop/ e middleware/ e reinicia o middleware
#   ./infra/multipass/launch.sh status     estado dos serviços, IP e /health do middleware
#   ./infra/multipass/launch.sh shell      abre uma shell como utilizador hadoop
#   ./infra/multipass/launch.sh delete     apaga a VM
#
# Variáveis opcionais: VM_NAME (dsn-hadoop), VM_CPUS (2), VM_MEMORY (4G), VM_DISK (20G) e
# API_URL (URL das Edge Functions usado pelo middleware; por omissão, o Supabase em produção).
set -euo pipefail

NAME="${VM_NAME:-dsn-hadoop}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CLOUD_INIT="$ROOT/infra/multipass/cloud-init.yaml"

command -v multipass >/dev/null || { echo "Instale o Multipass: https://canonical.com/multipass (macOS: brew install --cask multipass)" >&2; exit 1; }

# multipass exec encrava (100% CPU) quando o stdout não é um terminal nem um pipe (ex.: /dev/null);
# passar sempre a saída por um pipe evita o problema.
vm() { multipass exec "$NAME" -- "$@" | cat; }

vm_ip() { multipass info "$NAME" --format json | jq -r ".info[\"$NAME\"].ipv4[0]"; }

configure_api() {
  if [[ -n "${API_URL:-}" ]]; then
    echo "» Middleware configurado com API_URL=$API_URL"
    vm sudo bash -c "printf 'API_URL=%s\n' '$API_URL' > /etc/default/dsn-middleware"
  fi
}

sync_code() {
  echo "» A copiar hadoop/ e middleware/ para a VM…"
  local tmp tarball
  # Dentro do repositório: o Multipass instalado como snap (Linux) não lê o /tmp do host.
  tmp="$(mktemp -d "$ROOT/.dsn-tmp.XXXXXX")"
  tarball="$tmp/dsn-code.tgz"
  COPYFILE_DISABLE=1 tar -C "$ROOT" --no-xattrs --exclude node_modules -czf "$tarball" hadoop middleware
  multipass transfer "$tarball" "$NAME:/tmp/dsn-code.tgz"
  rm -rf "$tmp"
  vm sudo -u hadoop bash -c \
    'mkdir -p ~/dsn && tar -xzf /tmp/dsn-code.tgz -C ~/dsn && chmod +x ~/dsn/hadoop/*.py ~/dsn/hadoop/*.sh ~/dsn/middleware/curl/*.sh'
  configure_api
  vm sudo systemctl restart dsn-middleware
}

status() {
  local ip
  ip="$(vm_ip)"
  vm systemctl is-active hadoop dsn-middleware || true
  vm sudo -iu hadoop jps || true
  for _ in $(seq 1 30); do
    if curl -fsS "http://$ip:3000/health"; then echo; break; fi
    sleep 2
  done
  cat <<EOF

VM $NAME pronta.
  SSH:          ssh hadoop@$ip   (password 1234)
  Middleware:   http://$ip:3000   (POST /pipeline/<id>)
  HDFS (UI):    http://$ip:9870
  YARN (UI):    http://$ip:8088
EOF
}

case "${1:-up}" in
  up)
    if multipass info "$NAME" >/dev/null 2>&1; then
      echo "» A VM $NAME já existe; a garantir que está ligada."
      multipass start "$NAME"
    else
      echo "» A criar a VM $NAME (Ubuntu 24.04)…"
      multipass launch 24.04 --name "$NAME" \
        --cpus "${VM_CPUS:-2}" --memory "${VM_MEMORY:-4G}" --disk "${VM_DISK:-20G}" \
        --cloud-init "$CLOUD_INIT" --timeout 1800
    fi
    echo "» A aguardar o fim do cloud-init (instalação do Java e do Hadoop)…"
    # Código 2 = terminou com avisos (ex.: deprecations); só o código 1 é um erro real.
    rc=0; vm cloud-init status --wait || rc=$?
    if [[ $rc -eq 1 ]]; then
      vm cloud-init status --long || true
      vm tail -n 40 /var/log/cloud-init-output.log || true
      echo "O cloud-init falhou; vê o registo acima." >&2
      exit 1
    fi
    sync_code
    status
    ;;
  sync)   sync_code; status ;;
  status) status ;;
  shell)  multipass exec "$NAME" -- sudo -iu hadoop ;;
  delete) multipass delete --purge "$NAME" ;;
  *) sed -n '2,12p' "$0"; exit 1 ;;
esac

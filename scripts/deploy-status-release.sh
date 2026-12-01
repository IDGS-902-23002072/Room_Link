#!/usr/bin/env bash
# Despliega el servicio de estado en vm-roomlink-status.
#
# Mismo patrón atómico que deploy-azure-release.sh: se descomprime aparte, se
# migra, se cambia `current` de golpe y, si no queda listo, se vuelve a la
# versión anterior. Es un servicio distinto del de la app y no toca /opt/roomlink.
set -euo pipefail

root=/opt/roomlink-status
archive="$root/roomlink-status-release.tar.gz"
cd "$root"
staged=$(mktemp -d "$root/.release.XXXXXX")
old_current=
rollback_dir=
switched=false

cleanup() {
  local code=$?
  trap - EXIT
  cd "$root"
  if (( code != 0 )); then
    if [[ $switched == true ]]; then
      mv "$root/current" "$staged"
    fi
    if [[ -n $old_current && -d $old_current ]]; then
      mv "$old_current" "$root/current"
      [[ -n $rollback_dir ]] && rmdir "$rollback_dir"
      sudo -n systemctl restart roomlink-status || echo "No se pudo reiniciar la versión anterior." >&2
    fi
  fi
  rm -rf "$staged"
  rm -f "$archive"
  exit "$code"
}
trap cleanup EXIT

tar -xzf "$archive" -C "$staged"
test -s "$staged/dist/src/status-server.js"
test -s "$staged/public/index.html"
test -d "$staged/tests/functional"

cd "$staged"
# Con dependencias de desarrollo a propósito: esta VM no solo sirve la página,
# también corre las suites de monitoreo con Vitest cada pocos minutos.
npm ci

# Migraciones de la base de monitoreo. La VM de estado es su dueña, así que
# aquí es donde se aplican; producción solo escribe en ella.
migrated=false
for attempt in $(seq 1 12); do
  if node --env-file="$root/.env" dist/src/monitoring/migrate.js; then
    migrated=true
    break
  fi
  sleep 5
done
if [[ $migrated != true ]]; then
  echo "Las migraciones de monitoreo fallaron. Se conserva la versión activa." >&2
  exit 1
fi

cd "$root"
if [[ -d current ]]; then
  rollback_dir=$(mktemp -d "$root/.rollback.XXXXXX")
  old_current="$rollback_dir/current"
  mv current "$old_current"
fi
mv "$staged" current
switched=true

sudo -n systemctl restart roomlink-status

# `ready` aquí depende solo de la base de monitoreo: el servicio de estado no
# consulta `roomlink`, que puede estar caída sin que eso sea un fallo de este
# despliegue.
ready=false
for attempt in $(seq 1 20); do
  if curl -fsS --max-time 3 http://127.0.0.1:3100/ready \
      | node -e 'let body = ""; process.stdin.on("data", c => body += c); process.stdin.on("end", () => { try { const r = JSON.parse(body); if (r.status === "ready" && r.database === "connected") return; } catch {} process.exitCode = 1; });'; then
    ready=true
    break
  fi
  sleep 3
done
if [[ $ready != true ]]; then
  echo "El servicio de estado no quedó listo. Se intentará restaurar la anterior." >&2
  exit 1
fi

if [[ -n $old_current ]]; then
  rm -rf previous
  mv "$old_current" previous
  [[ -n $rollback_dir ]] && rmdir "$rollback_dir"
fi

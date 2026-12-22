#!/usr/bin/env bash
# Baja borradores de casos ANONIMIZADOS desde el servidor (fork AutoVenta, F2).
#
#   AUTOVENTA_SSH=usuario@servidor extraer.sh <slug-de-la-agencia> <salida.json>
#
# La base se lee en modo solo lectura. Las conversaciones pasan, dentro del
# servidor, a un contenedor sin red que las anonimiza; por SSH vuelve solo el
# resultado. La salida va FUERA del repo hasta que una persona la revise.
set -euo pipefail
: "${AUTOVENTA_SSH:?Falta AUTOVENTA_SSH=usuario@servidor}"
slug="${1:?Falta el slug de la agencia}"
salida="${2:?Falta el archivo de salida}"
[[ "$slug" =~ ^[a-z0-9-]+$ ]] || { echo "slug inválido" >&2; exit 1; }
cd "$(dirname "$0")"

COPYFILE_DISABLE=1 tar --no-xattrs -cf - anonimizar.ts extraer.sql | ssh "$AUTOVENTA_SSH" "bash -c '
set -euo pipefail
dir=\$(mktemp -d); trap \"rm -rf \$dir\" EXIT
tar xf - -C \$dir; chmod 755 \$dir; chmod 644 \$dir/*
docker exec -i -e PGOPTIONS=\"-c default_transaction_read_only=on\" crm-supabase-db-1 \
  psql -U postgres -d postgres -q -At -v ON_ERROR_STOP=1 -v slug=$slug < \$dir/extraer.sql |
docker run -i --rm --network none -v \$dir/anonimizar.ts:/tmp/anonimizar.ts:ro \
  --entrypoint node \$(docker inspect crm-app-1 --format {{.Config.Image}}) /tmp/anonimizar.ts
'" > "$salida"
echo "Borradores en $salida" >&2

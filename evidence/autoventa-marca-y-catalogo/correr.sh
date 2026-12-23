#!/usr/bin/env bash
# Siembra la agencia inventada, hace el recorrido y borra todo. Pide Supabase local
# de pie (y PW_CHROMIUM si el navegador no es el de Playwright), `pnpm e2e:env`, `pnpm e2e:build` y la app en marcha con ese mismo ambiente.
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ./.env.e2e; set +a
D=evidence/autoventa-marca-y-catalogo
trap 'pnpm exec tsx $D/qa-sembrar.mts --apagar' EXIT
pnpm exec tsx $D/qa-sembrar.mts
pnpm exec tsx $D/qa-recorrido.mts

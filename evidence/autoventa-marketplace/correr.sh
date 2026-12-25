#!/usr/bin/env bash
# Siembra dos agencias inventadas, hace el recorrido y borra todo. Pide Supabase local de
# pie, `pnpm e2e:env`, `pnpm e2e:build` y la app en marcha (`next start`) con ese ambiente.
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ./.env.e2e; set +a
D=evidence/autoventa-marketplace
trap 'pnpm exec tsx $D/qa-sembrar.mts --apagar' EXIT
pnpm exec tsx $D/qa-sembrar.mts
pnpm exec tsx $D/qa-recorrido.mts

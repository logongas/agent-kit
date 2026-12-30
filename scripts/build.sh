#!/usr/bin/env bash
# Compila lo que se compila en el kit: el back y el front de human-markdown, en lib/back/dist y lib/back/public.
# No toca human-markdown/lib/app: esa la recompila el hook pre-commit.
set -euo pipefail

# Las dependencias, si faltan o están anticuadas.
scripts/setup.sh

(cd human-markdown/lib/back && pnpm run build)
(cd human-markdown/lib/front && pnpm exec ng build)

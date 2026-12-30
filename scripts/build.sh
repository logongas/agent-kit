#!/usr/bin/env bash
# Compila lo que se compila en el kit: el back y el front de human-markdown, en lib/back/dist y lib/back/public.
# No toca human-markdown/lib/app: esa la recompila el hook pre-commit.
set -euo pipefail

# Las dependencias, solo si faltan o están anticuadas (como en human-markdown/lib/compilar-app).
for parte in back front; do
    marca="human-markdown/lib/$parte/node_modules/.package-lock.json"
    if [ ! -f "$marca" ] || [ "human-markdown/lib/$parte/package-lock.json" -nt "$marca" ]; then
        (cd "human-markdown/lib/$parte" && npm ci --no-audit --no-fund)
    fi
done

(cd human-markdown/lib/back && npm run build)
(cd human-markdown/lib/front && npx ng build)

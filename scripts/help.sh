#!/usr/bin/env bash
# Explica el proyecto y las recetas (es lo que sale con `just` a secas).
set -euo pipefail

cat <<'TXT'
agent-kit: skills y herramientas para los agentes de IA.
No tiene ninguna aplicación que arrancar: start, stop, reset-database-develop y las test-online-* solo lo dicen y acaban bien.
TXT
just --list

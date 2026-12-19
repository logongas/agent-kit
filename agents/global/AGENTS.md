# Agentes globales

Esta carpeta no tiene ningún agente ahora: lo único de terceros que el kit lleva en todos los proyectos es el skill `playwright-cli`, que vive en `skills/global/` y se documenta aquí.

## Playwright

El skill `skills/global/playwright-cli` no es nuestro: es una copia de Playwright (Microsoft, licencia Apache-2.0). No se edita aquí, porque los cambios se pierden al actualizarlo.

| Qué                             | Origen                                                          |
|---------------------------------|-----------------------------------------------------------------|
| `skills/global/playwright-cli/` | Paquete npm `@playwright/cli`, carpeta `skills/playwright-cli/` |

El skill necesita el comando `playwright-cli` en el ordenador. Lo instala `skills/global/playwright-cli.instalar.py`, que lanza `agent-kit-install.py` cada vez que enlaza el skill. Si el comando ya existe, el script no hace nada.

Si una versión anterior del kit dejó el servidor MCP de Playwright y sus agentes, el instalador los quita (ver `docs/INSTALACION.md`).

## Actualizar

El skill tiene que ser de la misma versión que el `playwright-cli` instalado. Desde la raíz del kit:

```bash
npm install -g @playwright/cli@latest
CLI="$(npm root -g)/@playwright/cli"

rm -rf skills/global/playwright-cli
cp -r "$CLI/skills/playwright-cli" skills/global/

git status --short skills/global
```

Antes de commitear, revisa el diff. Si aparecen scripts, léelos antes de aceptarlos, porque los ejecutará el agente.

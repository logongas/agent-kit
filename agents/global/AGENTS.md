# Agentes globales

## Playwright

El skill `skills/global/playwright-cli` y los agentes `playwright-test-*` de esta carpeta no son nuestros: son copias de Playwright (Microsoft, licencia Apache-2.0). No se editan aquí, porque los cambios se pierden al actualizarlos.

| Qué                                     | Origen                                                                                           |
|-----------------------------------------|--------------------------------------------------------------------------------------------------|
| `skills/global/playwright-cli/`         | Paquete npm `@playwright/cli`, carpeta `skills/playwright-cli/`                                  |
| `agents/global/playwright-test-*.md`    | Generados con `playwright init-agents --loop=claude`, del `playwright` que trae `@playwright/cli` |

El skill necesita el comando `playwright-cli` en el ordenador. Lo instala `skills/global/playwright-cli.instalar.py`, que lanza `agent-kit-install.py` cada vez que enlaza el skill. Si el comando ya existe, el script no hace nada.

Los agentes usan las herramientas del servidor MCP `playwright-test` (`npx playwright run-test-mcp-server`). Lo configura `playwright-test.instalar.py` una sola vez para el usuario (`claude mcp add -s user`, en `~/.claude.json`), así que sirve en todos los proyectos sin `.mcp.json`. Los `playwright-test-*.instalar.py` son enlaces a ese script, y el instalador lo lanza una sola vez. El servidor usa el Playwright del `node_modules` de cada proyecto: en un proyecto sin Playwright no arranca (Claude Code lo marca como fallido) y los agentes se quedan sin sus herramientas.

## Actualizar

El skill tiene que ser de la misma versión que el `playwright-cli` instalado. Desde la raíz del kit:

```bash
npm install -g @playwright/cli@latest
CLI="$(npm root -g)/@playwright/cli"

rm -rf skills/global/playwright-cli
cp -r "$CLI/skills/playwright-cli" skills/global/

D=$(mktemp -d)
(cd "$D" && node "$CLI/node_modules/playwright/cli.js" init-agents --loop=claude)
cp "$D"/.claude/agents/playwright-test-*.md agents/global/
rm -rf "$D"

git status --short skills/global agents/global
```

Antes de commitear:

- Revisa el diff. Si aparecen scripts, léelos antes de aceptarlos, porque los ejecutará el agente.
- Si `init-agents` crea agentes nuevos o deja de crear alguno, añádelos o bórralos aquí y vuelve a lanzar `agent-kit-install.sh --solo-global`.

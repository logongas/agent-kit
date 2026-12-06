# Skills de NestJS

Los skills de esta carpeta no son nuestros: son copias de repositorios de terceros. No se editan aquí, porque los cambios se pierden al actualizarlos.

| Skill               | Origen                                                                                                                                                | Carpeta en el origen                         | Licencia                                                    |
|---------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------|----------------------------------------------|-------------------------------------------------------------|
| `nestjs`            | [nestjs/agent-skills](https://github.com/nestjs/agent-skills), los oficiales de NestJS (de Kamil Myśliwiec, su creador). En npm es `@nestjs/skills` | `plugins/nestjs/skills/nestjs/`              | MIT (copiada en su `LICENSE` desde `plugins/nestjs/LICENSE`) |
| `nestjs-feature`    | igual                                                                                                                                                 | `plugins/nestjs/skills/nestjs-feature/`      | igual                                                       |
| `nestjs-auth`       | igual                                                                                                                                                 | `plugins/nestjs/skills/nestjs-auth/`         | igual                                                       |
| `nestjs-data`       | igual                                                                                                                                                 | `plugins/nestjs/skills/nestjs-data/`         | igual                                                       |
| `nestjs-testing`    | igual                                                                                                                                                 | `plugins/nestjs/skills/nestjs-testing/`      | igual                                                       |
| `nestjs-production` | igual                                                                                                                                                 | `plugins/nestjs/skills/nestjs-production/`   | igual                                                       |

El repositorio también trae el CLI del paquete npm (`bin/`, `scripts/`), el plugin de Claude Code y la extensión de Gemini CLI. Aquí solo están las carpetas de los skills.

No se usa `npx @nestjs/skills add --agent claude` (ni el plugin `nestjs@nestjs`, ni `npx skills add`) porque instala en el proyecto, y aquí los queremos en el kit para enlazarlos con `agent-kit-install.sh --grupos nestjs`. Por eso se copian a mano. Ese CLI deja un fichero `.nestjs-skills` en cada carpeta: aquí no se copia.

## Actualizar

Desde la raíz del kit:

```bash
D=$(mktemp -d)
git clone --depth 1 https://github.com/nestjs/agent-skills.git "$D/nest"

for s in "$D"/nest/plugins/nestjs/skills/*/; do
  n=$(basename "$s")
  rm -rf "skills/nestjs/$n"
  cp -r "$s" skills/nestjs/
  cp "$D/nest/plugins/nestjs/LICENSE" "skills/nestjs/$n/LICENSE"
done

rm -rf "$D"
git status --short skills/nestjs
git diff --stat skills/nestjs
```

Antes de commitear:

- Revisa el diff y comprueba que solo traen Markdown. Si aparecen scripts, léelos antes de aceptarlos, porque los ejecutará el agente.
- Si el repositorio ha borrado o renombrado un skill, el bucle no borra la carpeta vieja: bórrala a mano y actualiza la tabla.
- Si se añade o se borra un skill de este grupo, vuelve a lanzar `agent-kit-install.sh` en los proyectos que lo usan. Si solo cambia su contenido, no hace falta, porque los proyectos lo ven a través del enlace.

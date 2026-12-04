# Skills de Angular

Los skills de esta carpeta no son nuestros: son copias de repositorios de terceros. No se editan aquí, porque los cambios se pierden al actualizarlos.

| Skill                        | Origen                                                                                                                                              | Carpeta en el origen                 | Licencia                              |
|------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------|--------------------------------------|---------------------------------------|
| `angular-developer`          | [angular/skills](https://github.com/angular/skills) (el oficial de Google; también está dentro del repositorio principal de Angular)                | `angular-developer/`                 | MIT (en la cabecera de su `SKILL.md`) |
| `angular-material-developer` | [mofirojean/angular-ui-skills](https://github.com/mofirojean/angular-ui-skills), de Mofiro Jean. Documentación en angular-ui-skills-docs            | `skills/angular-material-developer/` | MIT (copiada en su `LICENSE`)         |

`mofirojean/angular-ui-skills` trae 5 skills (Angular Material, PrimeNG, ng-zorro, spartan-ng y ui-craft). Aquí solo está el de Angular Material.

No se usa `npx skills add` porque instala en el proyecto, y aquí los queremos en el kit para enlazarlos con `agent-kit-install.sh --grupos angular`. Por eso se copian a mano.

## Actualizar

Desde la raíz del kit:

```bash
D=$(mktemp -d)
git clone --depth 1 https://github.com/angular/skills.git "$D/ng"
git clone --depth 1 https://github.com/mofirojean/angular-ui-skills.git "$D/ui"

rm -rf skills/angular/angular-developer skills/angular/angular-material-developer
cp -r "$D/ng/angular-developer" skills/angular/
cp -r "$D/ui/skills/angular-material-developer" skills/angular/
cp "$D/ui/LICENSE" skills/angular/angular-material-developer/LICENSE

rm -rf "$D"
git diff --stat skills/angular
```

Antes de commitear:

- Revisa el diff y comprueba que solo traen Markdown. Si aparecen scripts, léelos antes de aceptarlos, porque los ejecutará el agente.
- Si un skill ha cambiado de nombre de carpeta o se ha movido en su repositorio, actualiza la tabla y los comandos de arriba.
- Si se añade o se borra un skill de este grupo, vuelve a lanzar `agent-kit-install.sh` en los proyectos que lo usan. Si solo cambia su contenido, no hace falta, porque los proyectos lo ven a través del enlace.

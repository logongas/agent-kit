---
description: Los skills del kit que son copias de repositorios de terceros (los de java, angular y nestjs, y playwright-cli) - de dónde sale cada uno, su licencia, por qué se copian a mano y no con npx skills add, cómo se actualizan y qué se revisa antes de commitear
---

# Skills de terceros

Los skills de `/skills/java/`, `/skills/angular/` y `/skills/nestjs/`, y `/skills/global/playwright-cli/`, no son nuestros:
son copias de repositorios de terceros. **No se editan aquí**, porque los cambios se pierden al actualizarlos.

Los de los grupos no se instalan con `npx skills add` porque instala en el proyecto, y aquí se quieren en el kit para
enlazarlos con `agent-kit-install.sh --groups <grupo>`. Por eso se copian a mano.

Las órdenes de esta página se lanzan desde la raíz del kit.

## Antes de commitear una actualización

- Revisa el diff y comprueba que solo trae Markdown (y la `LICENSE`). Si aparecen scripts, léelos antes de aceptarlos, porque los ejecutará
  el agente.
- Si un skill ha cambiado de nombre de carpeta o se ha movido en su repositorio, actualiza su tabla y sus órdenes en esta
  página.
- Si se añade o se borra un skill de un grupo, vuelve a lanzar `agent-kit-install.sh` en los proyectos que lo usan. Si solo
  cambia su contenido no hace falta, porque lo ven por el enlace.

## Java

| Skill | Origen | Carpeta en el origen | Licencia |
|---|---|---|---|
| `java-spring-framework` | [ayrtonaldayr/agent-skill-java-spring-framework](https://github.com/ayrtonaldayr/agent-skill-java-spring-framework). Ficha en [skills.sh](https://www.skills.sh/ayrtonaldayr/agent-skill-java-spring-framework/java-spring-framework) | `skills/java-spring-framework/` | MIT (lo dice su `package.json`; el repositorio no tiene `LICENSE`) |

El repositorio también trae un CLI de Node (`create-spring-app`) y plantillas de Maven y Gradle. El skill no los usa, así
que aquí solo está su carpeta.

```bash
D=$(mktemp -d)
git clone --depth 1 https://github.com/ayrtonaldayr/agent-skill-java-spring-framework.git "$D/spring"

rm -rf skills/java/java-spring-framework
cp -r "$D/spring/skills/java-spring-framework" skills/java/

rm -rf "$D"
git diff --stat skills/java
```

Si el repositorio añade un `LICENSE`, cópialo dentro de la carpeta del skill y actualiza la tabla.

## Angular

| Skill | Origen | Carpeta en el origen | Licencia |
|---|---|---|---|
| `angular-developer` | [angular/skills](https://github.com/angular/skills), el oficial de Google (también está dentro del repositorio principal de Angular) | `angular-developer/` | MIT (en la cabecera de su `SKILL.md`) |
| `angular-material-developer` | [mofirojean/angular-ui-skills](https://github.com/mofirojean/angular-ui-skills), de Mofiro Jean. Documentación en angular-ui-skills-docs | `skills/angular-material-developer/` | MIT (copiada en su `LICENSE`) |

`mofirojean/angular-ui-skills` trae 5 skills (Angular Material, PrimeNG, ng-zorro, spartan-ng y ui-craft). Aquí solo está el
de Angular Material.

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

## NestJS

Los seis salen de [nestjs/agent-skills](https://github.com/nestjs/agent-skills), los oficiales de NestJS (de Kamil Myśliwiec,
su creador; en npm, `@nestjs/skills`), de `plugins/nestjs/skills/<skill>/`: `nestjs`, `nestjs-feature`, `nestjs-auth`,
`nestjs-data`, `nestjs-testing` y `nestjs-production`. Licencia MIT, copiada en la `LICENSE` de cada uno desde
`plugins/nestjs/LICENSE`.

El repositorio también trae el CLI del paquete npm (`bin/`, `scripts/`), el plugin de Claude Code y la extensión de Gemini
CLI. Aquí solo están las carpetas de los skills. Tampoco se usan `npx @nestjs/skills add --agent claude` ni el plugin
`nestjs@nestjs`, porque también instalan en el proyecto. Ese CLI deja un fichero `.nestjs-skills` en cada carpeta: aquí no
se copia.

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

Si el repositorio ha borrado o renombrado un skill, el bucle no borra la carpeta vieja: bórrala a mano y actualiza la lista.

## playwright-cli

Es lo único de terceros que el kit lleva en todos los proyectos. Es una copia de Playwright (Microsoft, licencia
Apache-2.0): la carpeta `skills/playwright-cli/` del paquete npm `@playwright/cli`.

Necesita el comando `playwright-cli` en el ordenador. Lo instala `/skills/global/playwright-cli.instalar.py`, que lanza el
instalador del kit si falta ([cómo](instalador/arquitectura.md#un-programa-que-necesita-un-skill)). Por qué se usa en vez del
servidor MCP de Playwright y sus agentes, en las [decisiones de los tests e2e](test-e2e/ADR.md).

El skill tiene que ser de la misma versión que el `playwright-cli` instalado, así que se actualizan juntos:

```bash
npm install -g @playwright/cli@latest
CLI="$(npm root -g)/@playwright/cli"

rm -rf skills/global/playwright-cli
cp -r "$CLI/skills/playwright-cli" skills/global/

git status --short skills/global
```

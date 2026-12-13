---
description: Fase 5 - human-markdown con human-markdown.sh y human-markdown.cmd en la raíz y back/, front/, app/, compilar-app y pre-commit en lib/; el instalador enlaza human-markdown.sh, quita el enlace antiguo y migra el hook pre-commit; los skills lanzan human-markdown.sh; se actualizan .gitattributes y ejemplo-spec.md.
---

# Fase 5 · human-markdown

Deja `human-markdown/` con la estructura nueva:
- en la raíz, `human-markdown.sh`, `human-markdown.cmd` y `README.md`;
- en `lib/`, `back/`, `front/`, `app/`, `compilar-app` y `pre-commit`.

Sus tests siguen dentro de `lib/back` y `lib/front`, porque son parte de esos proyectos. El
comando pasa a llamarse `human-markdown.sh` en Linux y Git Bash. En Windows sigue siendo
`human-markdown.cmd`. Las instalaciones que ya existen (el enlace, el `.cmd` y el hook
`pre-commit`) se migran solas, y los skills lanzan `human-markdown.sh`.

- [✅] Mover con `git mv`:
  - `human-markdown/bin/human-markdown` a `human-markdown/human-markdown.sh`.
  - `human-markdown/bin/compilar-app` y `human-markdown/bin/pre-commit` a `human-markdown/lib/`.
  - `human-markdown/back/`, `human-markdown/front/` y `human-markdown/app/` a
    `human-markdown/lib/`.

  Quitar `bin/`. Mover a mano lo ignorado que haga falta para seguir desarrollando
  (`back/node_modules`, `front/node_modules`, `back/dist`, `back/public`): `mv`, sin git.
  - En el lanzador `human-markdown.sh`:
    - `APP` pasa a ser
      `${HUMAN_MARKDOWN_APP:-$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/lib/app}`;
    - los comentarios dicen el nombre nuevo, y `HUMAN_MARKDOWN_APP=<kit>/human-markdown/lib`
      para el árbol de desarrollo.
  - En `lib/compilar-app`:
    - `HM` (l. 15) es `human-markdown/` y `RAIZ` (l. 16) la del kit;
    - las rutas `$HM/back`, `$HM/front` y `app/back` pasan a `$HM/lib/...`;
    - la exclusión de la l. 39 pasa a `':!human-markdown/lib/app'`;
    - revisar `fuente="$tmp/repo/human-markdown"` y las copias de las l. 50-65.
  - En `lib/pre-commit`: mira `human-markdown/lib/back` y `human-markdown/lib/front`, lanza
    `human-markdown/lib/compilar-app --indice` y hace `git add -A -f -- human-markdown/lib/app`.
  - En `.gitattributes`, `human-markdown/app/**` pasa a `human-markdown/lib/app/**`, y se
    actualiza su comentario.
  - Rehacer el enlace de git `skills/global/k-human-markdown/references/ejemplo-spec.md` para que
    apunte a `../../../../human-markdown/lib/back/test/fixtures/banco-cuentas/spec.md`, con
    `ln -sfn` y `git add`.
  - Revisar en `lib/back/src` (sobre todo `cli.ts`) los textos de ayuda y los mensajes que nombran
    la orden (`human-markdown build`, `human-markdown start`…). Pasan a `human-markdown.sh`,
    ajustando sus tests si los comprueban, y se recompila la app con `lib/compilar-app`.
  - Hecho cuando `human-markdown/human-markdown.sh build` funciona sobre un `spec.md` de prueba y
    `human-markdown/lib/compilar-app` compila y pasa los tests de back.
- [✅] Crear `human-markdown/human-markdown.cmd` (CRLF):
  - Si falta `node`: `human-markdown: falta node (20 o posterior).` por stderr y sale con 1.
  - Lanza `node "%~dp0lib\app\back\dist\cli.js" %*`.

  En el instalador (`bin/lib/agent-kit-install.py`):
  - `cmd_human_markdown()` pasa a dar `["@echo off", '"%s" %%*' % ruta_cmd("human-markdown", "human-markdown.cmd")]`.
  - `escribir_cmd` se llama con las marcas
    `["human-markdown\\app\\back\\dist\\cli.js", "human-markdown\\human-markdown.cmd"]`. En
    `~/.local/bin` sigue llamándose `human-markdown.cmd`.
  - Actualizar el docstring (l. 597) y el mensaje de la l. 747 (`human-markdown/lib/app/back/node_modules`).
  - Hecho cuando existe el `.cmd` con CRLF y el instalador lo usa.
- [✅] Cambiar el nombre del enlace en el instalador:
  - `instalar_human_markdown` (l. 600):
    - enlaza `KIT/"human-markdown"/"human-markdown.sh"` como `human-markdown.sh`;
    - llama a `quitar_enlace_antiguo("human-markdown", "human-markdown.sh")`, la función de la
      fase 2.
  - Detección de la aplicación instalada (`resolver_aplicaciones`, l. 694-696, y `app_instalada`,
    l. 406-414). human-markdown está instalada si se cumple cualquiera de estas:
    - `~/.local/bin/human-markdown.sh` es un enlace al kit;
    - el antiguo `~/.local/bin/human-markdown` es un enlace al kit;
    - en Windows, `human-markdown.cmd` nombra al kit.

    Así las instalaciones que ya existen se siguen actualizando. Hacerlo como ya se hace con
    `LANZADOR_AGENT_SANDBOX`, por ejemplo con una constante `LANZADOR_HUMAN_MARKDOWN` y una lista
    de nombres antiguos.
  - Tests nuevos:
    - un enlace antiguo `~/.local/bin/human-markdown`, roto, se reconoce como instalado sin
      `--con-human-markdown`, se borra y queda `human-markdown.sh` hacia el nuevo;
    - un `~/.local/bin/human-markdown` ajeno se respeta.
  - Hecho cuando `python3 -m unittest discover -s bin/tests` pasa.
- [✅] Migrar el hook `pre-commit` en el instalador:
  - `HOOK_PRE_COMMIT` (l. 76-80) usa `human-markdown/lib/pre-commit`.
  - En `instalar_human_markdown` (l. 615-627), si el hook existe y contiene
    `human-markdown/bin/pre-commit`, se sustituye por `human-markdown/lib/pre-commit`, se escribe
    y se dice (`  ~ hook pre-commit: human-markdown/bin/pre-commit → human-markdown/lib/pre-commit`).
  - Si no contiene ninguna de las dos rutas, se avisa con la ruta nueva.
  - En `bin/tests/test_agent_kit_install.py`:
    - el kit falso (l. 108-111) usa `human-markdown/human-markdown.sh` y
      `human-markdown/lib/pre-commit`;
    - se actualizan las l. 701, 709 y 1985, los `assertEnlace` de human-markdown (ahora
      `~/.local/bin/human-markdown.sh`) y las pruebas del `.cmd` (l. 1627-1636, 1746, 1764 y
      1968);
    - el test de `ejemplo-spec.md` (l. 1888-1901) mira la ruta nueva;
    - se añaden tests: un hook con la ruta antigua se migra, uno ajeno se respeta y avisa, y un
      `.cmd` antiguo con `app\back\dist\cli.js` se rehace.
  - Hecho cuando `python3 -m unittest discover -s bin/tests` pasa.
- [✅] Cambiar los skills:
  - `skills/global/k-human-markdown/SKILL.md`:
    - todas las órdenes `human-markdown build|start|stop …` y `human-markdown <comando>` pasan a
      `human-markdown.sh …` (l. 27-111);
    - el párrafo de Windows (l. 68-70) dice que se deja `human-markdown.cmd` para PowerShell y
      cmd, y el enlace `human-markdown.sh` para Git Bash, que es con el que se lanzan las órdenes
      del skill;
    - la `description` y el título siguen hablando de la app human-markdown.
  - `skills/global/k-human-markdown/references/formato.md`: la orden y la ruta
    `human-markdown/lib/back/src/conversion/` (l. 3).
  - `skills/global/do-plan/SKILL.md`: `human-markdown.sh build`.
  - `.claude/skills/do-human-markdown-desarrollar/SKILL.md`:
    - `human-markdown/{app,front,back}` pasa a `human-markdown/lib/{app,front,back}`;
    - `human-markdown/bin/compilar-app` pasa a `human-markdown/lib/compilar-app`;
    - la orden pasa a `human-markdown.sh`;
    - `cd human-markdown/lib/front && npx ng test`;
    - `git restore human-markdown/lib/app && git clean -fdq human-markdown/lib/app/back/public`.
  - Hecho cuando
    `grep -rnE "human-markdown (build|start|stop|<)" skills .claude` no da nada y
    `grep -n "human-markdown/\(app\|front\|back\|bin\)" .claude/skills/do-human-markdown-desarrollar/SKILL.md`
    tampoco.
- [✅] Actualizar la documentación de esta fase:
  - `human-markdown/README.md`: la orden `human-markdown.sh`, las rutas `lib/` y el `.cmd`.
  - `agents_wiki/human-markdown/comun/{arquitectura,ADR}.md`, `agents_wiki/human-markdown/back/*`
    y `agents_wiki/human-markdown/front/**`, donde nombran `human-markdown/{back,front,app,bin}`,
    `bin/compilar-app`, `bin/pre-commit`, `bin/human-markdown` o la orden.
  - `agents_wiki/agent-sandbox/{ADR,implementacion/instalador}.md`, donde nombran la orden
    `human-markdown`.
  - En `AGENTS.md`:
    - la viñeta de human-markdown (`human-markdown.sh`);
    - la sección «Windows» (`human-markdown.cmd` y el enlace `human-markdown.sh`);
    - la nota de las claves que lee con `sed` `human-markdown/lib/pre-commit`.
  - `INSTALACION.md` (también su nota de `sed`) y `HUMAN-MARKDOWN.md`.
  - Hecho cuando
    `grep -rn "human-markdown/\(app\|back\|front\|bin\)" --exclude-dir=agents_plans --exclude-dir=node_modules --exclude-dir=lib .`
    no da nada que hable del código actual, y la orden aparece siempre como `human-markdown.sh`
    (o `human-markdown.cmd` en Windows).
- [✅] Comprobar que todo funciona:
  - Pasan `python3 -m unittest discover -s bin/tests`, los de `agent-progress/tests`, los de
    `github/tests` y los de `agent-sandbox/tests`.
  - `human-markdown/lib/compilar-app` compila front y back y pasa los tests de back.
  - `cd human-markdown/lib/front && npx ng test --watch=false` pasa.
  - `human-markdown/human-markdown.sh build` funciona sobre el spec de
    `lib/back/test/fixtures/banco-cuentas/`, en una copia temporal.
  - En una copia temporal del kit (con su `.git`), con `HOME` temporal, un enlace antiguo
    `~/.local/bin/human-markdown` a `<kit>/human-markdown/bin/human-markdown` y un
    `.git/hooks/pre-commit` antiguo con `human-markdown/bin/pre-commit`,
    `bin/agent-kit-install.sh --solo-global`:
    - migra el hook;
    - deja `~/.local/bin/human-markdown.sh` apuntando a `<kit>/human-markdown/human-markdown.sh`;
    - quita el enlace antiguo.
  - `git status` no enseña ficheros de `human-markdown/lib/app` sin seguir que no deberían estar.

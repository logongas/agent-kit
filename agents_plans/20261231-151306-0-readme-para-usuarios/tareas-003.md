---
description: README.md y human-markdown/README.md reescritos para quien solo usa el kit, con sus capturas.
---

# Fase 3 · Los README de usuario

`README.md` y `human-markdown/README.md` cuentan todo lo que necesita quien usa el kit, y nada interno.

- [ ] Escribir en `README.md` la instalación y los proyectos
  Reescribir `/README.md`, tuteando y solo para Linux, con estos apartados (el cuarto, en la tarea siguiente):
  1. **Qué es**: skills para Claude Code y OpenCode que dan un flujo de trabajo con issues, git, planes, wiki y tests.
  2. **Instalar agent-kit** (una vez por ordenador). Requisitos: git 2.38 o posterior con nombre y correo (con sus dos
     órdenes), Claude Code u OpenCode (con sus enlaces) y Python 3.8 o posterior; docker y sbx **no** hacen falta. Después
     `git clone https://github.com/logongas/agent-kit.git ~/agent-kit`, `cd ~` y `~/agent-kit/agent-kit-install.sh`. Cada
     pregunta, con su captura de `img/instalador/`, qué contestar y qué pasa. Qué es «Te queda por hacer» y que hay que
     abrir una terminal nueva. Para actualizar, `git pull` en `~/agent-kit`. No mover la carpeta: los skills apuntan a ella.
  3. **Preparar un proyecto**:
     - Bajarlo con `git-clone.sh <url>`, con el árbol `reservas-api/main` y los worktrees `issue_34_login` a su lado y por
       qué. A mano: `mkdir reservas-api` y `git clone <url> reservas-api/main`. La subcarpeta se llama como la rama de
       desarrollo; si es `develop`, `git clone -b develop <url> reservas-api/develop`. Un clon normal también vale, pero los
       worktrees quedan junto a los demás proyectos.
     - Lanzar `agent-kit-install.sh` en la carpeta del clon, con las capturas y qué contestar en cada pregunta. Avisar de
       que sin `origin` propone `gitlab`.
     - Qué ficheros commitear, y que al clonarlo en otro ordenador se vuelve a lanzar.
     - Requisitos del proyecto, en una tabla con para qué hace falta cada uno y qué pasa si falta: `origin` en GitHub o
       GitLab, sesión de `gh` o `glab`, la rama de desarrollo en `origin`, el `justfile` (se le pide al agente que lo cree)
       y Playwright, solo para los tests e2e (también se le pide al agente).
  No se nombran las opciones del instalador, Windows ni cómo está hecho nada por dentro. Se sabe que está hecho cuando cada
  afirmación coincide con el instalador, las imágenes existen y alguien que no conoce el kit puede seguirlo sin abrir otro
  fichero.
- [ ] Escribir en `README.md` los skills
  Apartado **Los skills**, tras los anteriores. Por cada uno: para qué sirve, la orden con un ejemplo, dónde se lanza, qué
  pregunta, qué deja y qué no hace. Partir de los textos del README actual y comprobarlos con cada `SKILL.md`.
  - **Git**: `/do-git-issue-create`, `/do-git-commit`, `/do-git-update`, `/do-git-issue-close`.
  - **Planes**: `/do-plan`, `/do-plan-aplicar`, `/do-agent-progress` (con `agent-progress/lib/screenshot.png`; se sale con
    `q`; con herdr avisa si el agente está parado).
  - Dentro de `/do-plan-aplicar`: local, sandbox o cloud, y **solo la preparación** de los dos últimos. Sandbox: Linux
    x86_64; contestar que sí a la pregunta del instalador; cerrar la sesión y volver a entrar; `agent-sandbox.sh setup`,
    que pide entrar en Docker y en Claude. Cloud: solo GitHub; contestar que sí en el proyecto; el secreto
    (`claude setup-token` y `gh secret set CLAUDE_CODE_OAUTH_TOKEN`, o `OPENCODE_API_KEY`); GitHub Pages con origen
    «GitHub Actions»; el `justfile`; commitear y subir los ficheros a la rama por defecto. Sin enlaces a `docs/`.
  - **Wiki**: `/do-wiki-update` (también acepta un commit, un rango o una ruta).
  - **Tests**: `/do-test-reparar`, `/do-test-revisar`, `/do-test-e2e-depurar`, `/do-test-e2e-crear`,
    `/do-test-e2e-reparar`, con las palabras escenario, guion y test.
  - **Los que carga el agente solo**, una línea cada uno: `k-wiki`, `k-just`, `k-human-markdown` (enlaza a
    `human-markdown/README.md`), `k-test-e2e`, `k-test-bombadil` y `playwright-cli`.
  - **Por tecnología**, en una tabla: los de java, angular y nestjs, que se eligen al preparar el proyecto.
  No se nombra `/do-programar`, ni hay apartados de «El día a día», `justfile` o «Aplicaciones», ni enlaces a los
  `SKILL.md`. Se sabe que está hecho cuando están todos los skills de `skills/` menos `do-programar` y cada afirmación
  coincide con su `SKILL.md`.
- [ ] Escribir `human-markdown/README.md` para el usuario
  Antes de reescribirlo, comprobar que lo técnico que tiene (partes, desarrollar, `HUMAN_MARKDOWN_APP`, compilar
  `lib/app`) está en `agents_wiki/human-markdown/`, y pasar allí lo que falte. La página cuenta, con las capturas de
  `img/human-markdown/`: qué es y para qué sirve; cómo se instala (contestar que sí en el instalador) y que hay que abrir el
  agente dentro de herdr para poder pedirle cambios; cómo se empieza (pedirle al agente una especificación, también con
  `/do-plan`, y abrir la dirección que da); las vistas; marcar lo revisado y qué pasa si después cambia; confirmar, corregir
  o responder lo pendiente; pedir un cambio con el robot 🤖, y pedirle al agente que la pare. Fuentes:
  `agents_wiki/human-markdown/dominio/`. **No se nombra ningún script ni orden** de la app, ni cómo está hecha. Cambiar
  `.claude/skills/do-human-markdown-desarrollar/SKILL.md:19`, que manda leer este README, para que mande a la wiki.
- [ ] Comprobar que todo funciona
  Todos los enlaces relativos, imágenes y anclas de los dos README existen. `docs/` aún existe y puede enlazar a anclas del
  README que ya no están: se arregla en la fase 4, al borrarlo. `just build` y `just test-offline-fast` en verde.
- [ ] Actualizar la wiki
  Con `k-wiki`: en `agents_wiki/index.md` y donde se nombre `human-markdown/README.md` como documento técnico, corregirlo.

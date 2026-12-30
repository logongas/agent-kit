---
description: Cómo instala agent-kit-install.py agent-cloud (--agent-cloud) - el enlace de la orden agent-cloud.sh en ~/.local/bin, cuándo se instala y se guarda en agents.config.json, qué hace en el proyecto (copia de la plantilla sin pisar y etiqueta en GitHub), qué hay que copiar a mano en un proyecto ya instalado cuando cambia la plantilla, qué pasa con un proyecto de GitLab y con un insteadOf que esconde github, Windows y cómo se prueba (AgentCloudTest)
---

# El instalador y agent-cloud

El instalador del kit (`/lib/agent-kit-install.py`) instala agent-cloud con `--agent-cloud`. Cómo se usa y qué queda por hacer a mano está en [`/docs/AGENT-CLOUD.md`](/docs/AGENT-CLOUD.md); esta página cuenta cómo está hecho.

## Qué instala

Tiene dos partes, una de la máquina y otra del proyecto.

| Parte | Función | Qué hace |
|---|---|---|
| Máquina | `instalar_agent_cloud()` | Enlaza `/agent-cloud/agent-cloud.sh` en `~/.local/bin/agent-cloud.sh`. La orden encuentra el resto del kit resolviendo el enlace |
| Proyecto | `instalar_agent_cloud_en_proyecto()` | Copia la plantilla, crea la etiqueta y escribe lo que queda por hacer: los secretos, Pages, las recetas de `just` y commitear y subir a la rama por defecto |

- **La plantilla** (`copiar_plantilla_agent_cloud()`): copia a la raíz del repositorio, también si se lanza desde una subcarpeta, los ficheros de `/agent-cloud/plantilla/` que falten. Nunca pisa uno que ya exista, porque el proyecto los adapta. Son copias y no enlaces: se commitean, porque GitHub los lee del repositorio, así que no van al bloque del `.gitignore`.
- **La etiqueta** (`crear_etiqueta_agent_cloud()`): con `gh label list` y, si no está, `gh label create agent-cloud`. Si `origin` es de `github.com` se le pasa como `--repo`, porque en un fork `gh` podría elegir el repositorio original. Sin `gh`, sin sesión o si falla, avisa con la orden para crearla y sigue.

El instalador no pone secretos ni activa Pages.

## Cuándo se instala y cuándo se guarda

`agent-cloud` está en `APLICACIONES`. La orden se instala si se pide con `--agent-cloud`, si el config del proyecto la lista en `aplicaciones` o si ya está instalada en la máquina (así se mantiene sola, también con `--update` y desde el hook `post-merge`).

La parte del proyecto solo se hace si el proyecto lo lleva (`--agent-cloud` o el config), y entonces se apunta en `aplicaciones`. Por eso va en `instalar_proyecto()` y no en `instalar_aplicaciones()`, que no conoce el proyecto. Tenerla instalada en la máquina no toca ningún proyecto, y con `--update`, o si se responde que no a instalar lo del proyecto, solo se instala la orden.

## Un proyecto que ya lo tenía

Los workflows compartidos y los scripts se usan siempre de `master`: les llegan solos. Los tres ficheros de la plantilla no, porque el instalador nunca los pisa: si cambian en el kit, se copian a mano.

**Para tener la rama opcional en el formulario**, desde la raíz del proyecto, en su rama por defecto:

```bash
cp <kit>/agent-cloud/plantilla/.github/ISSUE_TEMPLATE/agent-cloud.yml .github/ISSUE_TEMPLATE/agent-cloud.yml
```

y se commitea y se sube. Es lo único que hace falta. Un formulario con la rama obligatoria sigue valiendo: escribiendo en ella la principal, también se crea la del issue. El workflow no hay que tocarlo, porque ya concede los permisos que se usan (`contents: write` e `issues: write`).

`agent-cloud-preparar` es del proyecto, y no se copia encima. Uno adaptado a mano sigue valiendo. Para cambiarlo por el de la plantilla, que no hay que adaptar, se ponen en `agents.config.json` los `grupos` y la versión de `java`, se borra y se vuelve a lanzar `agent-kit-install.sh --agent-cloud`. Si el proyecto tiene `test-offline-slow` implementada, lo que necesite tienen que instalarlo la receta `setup` o esta preparación, porque `comprobar` la pasa.

## Proyectos de GitLab

agent-cloud solo funciona con GitHub. `es_de_gitlab()` lo decide por `repositorio` de `agents.config.json` y, si no lo dice, por la URL de `origin` (es de GitLab si no contiene `github`; sin `origin` no se considera GitLab). En un proyecto de GitLab avisa, no instala y lo quita del config (con `--agent-cloud` el instalador sale además con 1); si la orden ya estaba en la máquina, la sigue manteniendo.

La URL que mira es la de `git remote get-url`, con los `insteadOf` de git aplicados. Si uno la convierte en otra sin `github` y no hay `repositorio` en el config, el instalador trata el proyecto como GitLab. La orden `agent-cloud.sh` sí lo reconoce, porque además mira la URL escrita en la configuración de git. Se arregla poniendo `"repositorio": "github"` en `agents.config.json`.

## Windows

La orden es de bash y no tiene `.cmd`: en Windows solo queda el enlace, para Git Bash.

## Pruebas

`AgentCloudTest`, en `/bin/tests/test_agent_kit_install.py`, sin red: con un `gh` falso que apunta sus órdenes. Ver [pruebas.md](pruebas.md).

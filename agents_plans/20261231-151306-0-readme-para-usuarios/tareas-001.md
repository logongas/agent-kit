---
description: /do-git-issue-create copia al worktree los enlaces de los skills y agentes de grupo que git ignora.
---

# Fase 1 · Los skills de grupo en los worktrees

El worktree que crea `/do-git-issue-create` tiene los mismos skills y agentes de grupo que la carpeta principal.

- [ ] Copiar los enlaces de los grupos al worktree en `/do-git-issue-create`
  En `skills/global/do-git-issue-create/SKILL.md`, «Fase 5 — Preparar el worktree», añadir un punto 3 tras el de
  `settings.local.json`: los enlaces simbólicos de `.claude/skills/` y `.claude/agents/` de la carpeta principal que git
  ignora se copian, como enlaces, a la misma ruta del worktree. Son los que deja `agent-kit-install.sh` y apuntan al kit
  con ruta absoluta, así que valen en cualquier carpeta. Con una orden de bash dada en el skill, que:
  - solo copia enlaces (`[ -L ]`), con `cp -P`, y no pisa nada que ya exista en el worktree;
  - solo copia los que el `.gitignore` del worktree ignora (`git -C <worktree> check-ignore -q <ruta>`), para no dejar
    ficheros sin seguimiento; si alguno no está ignorado, avisa de que falta commitear el `.gitignore` del proyecto;
  - no falla si no hay ninguno.
  Cambiar también la `description` del skill si enumera lo que prepara. Se sabe que está hecho cuando la orden, probada en
  un repositorio temporal con un enlace ignorado, otro sin ignorar y una carpeta real, copia solo el primero, y
  `git status` del worktree sale limpio.
- [ ] Comprobar que todo funciona
  `just build` y `just test-offline-fast` en verde.
- [ ] Actualizar la wiki
  Con el skill `k-wiki`: buscar en `agents_wiki/` dónde se cuenta qué lleva el worktree de un issue o qué hace
  `do-git-issue-create` (empezar por `git-manager/arquitectura.md`) y añadir los enlaces. Si no se cuenta en ningún sitio,
  nada.

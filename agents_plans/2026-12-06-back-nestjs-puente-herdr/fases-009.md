---
description: Fase 9 - el skill que explica a Claude qué es human-markdown y cómo usar start, build y stop, versionado en el repo y enlazado en ~/.claude/skills.
sources:
  - resource: fases.md
---

# Fase 9 · Skill para Claude

Que Claude, trabajando en cualquier proyecto con un `spec.md`, sepa levantar human-markdown para que la persona revise,
regenerar `spec.json` y pararlo.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; su tarea **no es
de programar** y la hace el subagente de `/do-plan-aplicar` sin `/do-programar`; su check lo marca quien la lanza.
**Preguntas**: no se le pregunta al usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

Quien maneja el back es Claude (decisión 2 de [back.md](back.md)); sin un skill no sabe que existe ni cómo usarlo. Va
al final para describir el flujo ya terminado y probado (fases 1-8).

## Contexto

- Decisión 13 de [fases.md](fases.md): `skill/human-markdown/SKILL.md` en el repo y enlace en
  `~/.claude/skills/human-markdown`; el CLI por su ruta absoluta
  (`/home/logongas/Documentos/desarrollo/human-markdown/back/dist/cli.js`).
- Comandos: `build`, `start`, `stop` (fases 2 y 7); errores de `build` con `spec.md:<línea>`.
- Lo que le llega a Claude de la persona: el mensaje de cuatro líneas que construye el front
  (`front/src/app/core/peticion/peticion.ts`, «[human-markdown] Petición de cambio desde …»).
- Formato de un skill: los de `~/.claude/skills/` (cabecera YAML con `name` y `description`).

## Tareas

- [✅] [9.1 · `SKILL.md` de human-markdown](fases-009-001.md) (no es de programar)

## Comprobación de la fase

`~/.claude/skills/human-markdown/SKILL.md` existe (enlace al del repo) y lo que dice funciona: seguirlo paso a paso con
una copia de banco-cuentas (`build`, `start` con un panel real con `claude`, abrir la URL, `stop`) sin mandar prompts.

## Decisiones

Las de [fases.md](fases.md) (5, 13).

## Documentación

- `comun/arquitectura.md`: el skill `skill/human-markdown/` y cómo se instala (enlace).
- `dominio/flujo-de-trabajo.md`: Claude levanta la app para que la persona revise y la para al acabar, si la página
  cuenta quién la abre.
- `index.md`.

## Dudas pendientes

Ninguna.

## Descartado

Skill solo en `~/.claude/skills` (sin versionar) o solo en `.claude/skills` del repo (decisión 13).

## Fuera de alcance

Instalar el back en otras máquinas; publicar el skill.

---
description: Fase 3 del back - leer spec.json de forma tolerante a escrituras a medias y exponer GET /api/spec.json y GET /api/spec/version para el polling del front.
sources:
  - resource: fases.md
---

# Fase 3 · Lectura

Que el front pueda leer la especificación y saber si ha cambiado.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero y su check lo marca quien la lanza. **Preguntas**: no se le pregunta al
usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

Claude cambia `spec.json` con `build` sin avisar al back (decisión 4 de [back.md](back.md)); el front hará polling de
una versión cada 2 s (decisión 3) y releerá todo si cambia. La lectura no puede romperse si coge el fichero a medio
escribir.

## Contexto

- [back.md](back.md) › «Endpoints» y «Versión y polling».
- El front lee hoy `GET /api/spec.json` con `httpResource` (`front/src/app/api/spec/spec-api.ts`); el contrato del
  JSON no cambia.
- `ArranqueConfig.spec` (tarea 1.4) da la ruta.

## Tareas

- [✅] [3.1 · `SpecFileService`: lectura tolerante y versión](fases-003-001.md)
- [✅] [3.2 · `GET /api/spec.json`](fases-003-002.md)
- [✅] [3.3 · `GET /api/spec/version`](fases-003-003.md)

## Comprobación de la fase

Tests en verde; con el servidor arrancado (`HM_SPEC=…`), `curl http://127.0.0.1:3000/api/spec.json` y
`/api/spec/version` responden, y la versión cambia tras un `build`.

## Decisiones

Las de [fases.md](fases.md) (503 sin versión buena) y [back.md](back.md) (3, 4).

## Documentación

- `comun/api.md` (nueva): contrato front↔back con `GET /api/spec.json`, `GET /api/spec/version` y el formato de errores
  `{mensajes}`.
- `back/ADR.md`: ADR-01 (polling de versión) con el texto de [back.md](back.md) › Documentación.
- `back/arquitectura.md`: módulo `spec/`.
- `back/glosario.md`: versión.
- `index.md`.

## Dudas pendientes

Ninguna.

## Descartado

Lo de [back.md](back.md) (websocket, SSE, cambios parciales).

## Fuera de alcance

Seguridad (fase 6): estos endpoints aún no piden token.

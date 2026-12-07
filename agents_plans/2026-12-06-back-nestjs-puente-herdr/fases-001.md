---
description: Fase 1 del back - proyecto NestJS en back/, filtro de errores {mensajes} con validación Zod, escritura atómica con lock y configuración de arranque escuchando en 127.0.0.1.
sources:
  - resource: fases.md
---

# Fase 1 · Andamio

Crear `back/` con lo que necesitan todas las fases siguientes: el proyecto Nest, el formato de errores, la escritura
segura de `spec.json` y la configuración con la que arranca.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero y su check lo marca quien la lanza. **Preguntas**: no se le pregunta al
usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

No hay `back/`. Antes de cualquier endpoint hace falta un proyecto que compile y pase tests, un formato de errores que
entienda el front (`mensajesError()` lee `error.mensajes[]`), la escritura atómica con lock que compartirán `build` y
`PATCH /api/vista`, y la configuración de arranque (spec, panel, puerto, token, carpeta del front).

## Contexto

- Diseño: [back.md](back.md) › «Estructura de `back/`», «Errores», «Escritura»; decisiones 9 y 14 de [fases.md](fases.md).
- Skills: `/.claude/skills/nestjs/SKILL.md` (crear el proyecto con `npx @nestjs/cli new . --skip-git --package-manager npm`
  en carpeta vacía, ESM, `.js` en imports, `import.meta.dirname`), `nestjs-feature` (filtros, `APP_FILTER`, Zod),
  `nestjs-testing` (e2e con `configureApp` en `src/app.setup.ts`).
- El front espera errores `{ mensajes: string[] }` (`front/src/app/api/api.ts`, `mensajesError`).

## Tareas

- [✅] [1.1 · Proyecto Nest en `back/`](fases-001-001.md)
- [✅] [1.2 · Filtro de errores `{mensajes}` y validación Zod global](fases-001-002.md)
- [✅] [1.3 · Escritura atómica y lock](fases-001-003.md)
- [✅] [1.4 · Configuración de arranque y escucha en 127.0.0.1](fases-001-004.md)

## Comprobación de la fase

`cd back && npm run build && npm test && npm run test:e2e` en verde, y
`HM_SPEC=<ruta a un spec.json> HM_PANEL=w1:p1 node dist/main.js` escucha en `127.0.0.1:3000`.

## Decisiones

Las de [fases.md](fases.md) y [back.md](back.md); ninguna propia.

## Documentación

- `back/arquitectura.md` (nueva): carpetas de `back/src`, `app.setup.ts`, configuración de arranque (`HM_*`), formato de
  errores, utilidades de `common/` (escritura atómica, lock).
- `back/glosario.md` (nuevo): lock, escritura atómica, configuración de arranque.
- `comun/arquitectura.md`: el back ya existe en `back/`; comandos de compilación y tests.
- `index.md`: las páginas nuevas.

## Dudas pendientes

Ninguna.

## Descartado

Nada.

## Fuera de alcance

Endpoints (fases 3 a 6) y comandos del CLI (fases 2 y 7).

---
description: Fase 4 del back - guardar en spec.json lo que hace la persona (revisado, pendientes y posiciones) fusionándolo bajo lock con PATCH /api/vista.
sources:
  - resource: fases.md
---

# Fase 4 · Vista

Que el back sea el único que escribe `vista` en `spec.json`, sin perder nada aunque Claude ejecute `build` a la vez.

Fase de [fases.md](fases.md) (sus reglas mandan). Se aplica con `/do-plan-aplicar` sobre este fichero; cada tarea se
programa con `/do-programar` sobre su fichero y su check lo marca quien la lanza. **Preguntas**: no se le pregunta al
usuario; se toma la respuesta recomendada y se apunta en el resumen.

## Intención

Hoy el front guarda revisado, pendientes y posiciones en `localStorage`, lo que contradice `dominio/revisado.md`
(regla 4) y se pierde al cambiar de navegador. Pasa a `spec.json` a través del back (decisión 5 de [back.md](back.md)).

## Contexto

- `vista` en el schema (`back/schema/spec.schema.json`): `posiciones` (`{claveDiagrama: {nodo: {x, y}}}`, claves
  `^diagramas-(entidades|pantallas)(/.+)?$|^estados/.+$`), `revisado` (`{clave: {huella, fecha}}`), `pendiente`
  (`{S-nn|Q-nn: {huella, decision: confirmado|corregido|respondido, texto?}}`).
- El front guarda hoy las posiciones **por diagrama** (una clave de `localStorage` por diagrama): el PATCH reemplaza el
  mapa entero de un diagrama.
- La fecha de la marca la pone el back (decisión 17 de [fases.md](fases.md)).
- Lock y escritura atómica: tarea 1.3; lectura: `SpecFileService` (3.1); `build`: tarea 2.9.

## Tareas

- [✅] [4.1 · `VistaService`: fusión bajo lock](fases-004-001.md)
- [✅] [4.2 · `PATCH /api/vista`](fases-004-002.md)

## Comprobación de la fase

Tests en verde, incluido el de concurrencia con `build`.

## Decisiones

Las de [fases.md](fases.md) (17) y [back.md](back.md) (5, 13).

## Documentación

- `comun/api.md`: `PATCH /api/vista` (cuerpo, `null` borra, respuesta `{version}`, la fecha la pone el back).
- `back/ADR.md`: ADR-02 (el back es el único que escribe `vista`) con el texto de [back.md](back.md) › Documentación.
- `back/arquitectura.md`: módulo `vista/`.
- `dominio/revisado.md`: regla 4 ya dice que se guarda en `spec.json`; añadir que la fecha de la marca es la del día
  en que se guardó, si la página la menciona.

## Dudas pendientes

Ninguna.

## Descartado

Seguir con `localStorage`; escribir sin lock (lo de [back.md](back.md)).

## Fuera de alcance

Cambiar el front (fase 8); migrar lo que haya en `localStorage`.

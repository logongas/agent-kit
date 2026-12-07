---
description: Tarea 22 de la Fase 2 - features/requisito/componentes/requisito-fila (mlt-requisito-fila), una fila de la vista Requisitos con su check, su referencia, el texto y qué casos de uso, operaciones y reglas lo cubren.
---

# 22 · `mlt-requisito-fila`

## Objetivo

Port de `row(r)` y `covHtml(r)` de la vista `requisitos`.

## Ficheros a crear

- `front/src/app/features/requisito/componentes/requisito-fila/requisito-fila.{ts,html,spec.ts}`

## Contrato

```ts
// mlt-requisito-fila (class RequisitoFila) — inyecta SpecService
readonly requisito = input.required<Requisito>();     // de core/spec/modelo.ts
```

Raíz con `[attr.id]="requisito().id"` (ancla del `flash`), `[attr.data-ask]` `«requisito <id>»` y la clase `c-requisito-fila--fuera` si `prioridad === 'fuera de alcance'`.
Colocación con `l-columns`/`l-flex`:

1. `mlt-revision-check [clave]="id"`.
2. `mlt-ref [id]`.
3. El texto con `mlt-texto-enlazado`.
4. Cobertura (`spec.m.coberturaDeReq(id)`, tarea 02): un `mlt-ref` por cada caso de uso, un `mlt-operacion-enlace [entidad] [nombre]` por cada operación y un
   `mlt-ref` por cada regla, en un `l-flex` que pasa a la línea siguiente. Si no hay nada: «—» si es «fuera de alcance»; si no, `mlt-chip [tono]="'peligro'"` «sin cubrir».

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `row(r)` en la vista `requisitos` (≈ líneas 816-835), `covOf`, `covHtml`, `accLink`; CSS `.req`, `.req.out`, `.cov`, `.nocov`.
Capturas `A-explorador_requisitos.png`, `A-explorador_requisitos-R-03.png`, `A-explorador_requisitos-deseable.png`.

## Criterios de aceptación

- La cobertura sale de `Especificacion.coberturaDeReq` (no se recalcula en el componente); la operación se enlaza con `mlt-operacion-enlace`.
- «sin cubrir» solo si la cobertura está vacía y el requisito no es «fuera de alcance».

## Tests esperados

(Los escribe el paso de tests; `SpecService` falso con `Especificacion` mínimo, `RevisionService` falso, `provideRouter([])`.) Se crea; cubierto por un caso, una operación y una regla (un
chip de cada); sin cobertura imprescindible → «sin cubrir»; sin cobertura y fuera de alcance → «—»; clase `--fuera`; `id` y `data-ask`.

## Fuera de alcance de la tarea

Las tres listas por prioridad y el aviso «N imprescindibles sin cubrir» (página; usa `requisitosSinCubrir()`); estilos.

---
description: Tarea 02 de la Fase 2 - amplía core/spec/modelo.ts con los métodos que piden los componentes de actor, requisito, regla, entidad y diagramas (actores, cobertura de requisitos, reglas por tipo, diagramas con los que faltan, propietario de una regla), con tests de la clase Especificacion.
---

# 02 · Modelo `Especificacion` ampliado

## Objetivo

Los componentes de las features no deben calcular en la plantilla lo que es lógica de la spec. Añadir a `Especificacion` los métodos
puros que faltan (port de lo que el prototipo calcula suelto en `A-explorador.html`), y cubrirlos con tests. Es un **cambio sobre código
de la Fase 0** (`core/spec/modelo.ts`): no se cambia nada de lo que ya hay.

## Ficheros a modificar o crear

- Modificar `front/src/app/core/spec/modelo.ts`.
- Crear `front/src/app/core/spec/modelo.spec.ts` (lo escribe el paso de tests; ver abajo).

## Contrato (todo nuevo; lo existente no cambia)

Funciones y métodos, con los tipos exportados que se indican:

```ts
/** Dónde vive una regla: «Transferencia › Enviar», «Cuenta» o «P-04». (Lo que hoy hace `ruleOwner`.) */
export function propietarioDeRegla(r: Regla): string;           // y `ruleOwner` pasa a llamarla

export interface Cobertura { casos: CasoUso[]; operaciones: Operacion[]; reglas: Regla[]; }
export interface DiagramaVista {
  nombre: string;       // «Diagrama completo» / «Todas las entidades» / «Todas las pantallas» en el completo
  items: string[];      // solo los que existen en la spec
  faltan: string[];     // los declarados que no existen
  completo: boolean;
  sub: string;          // «3 entidades», «1 pantalla»
}
```

Métodos de `Especificacion`:

- `casosDeActor(nombre: string): CasoUso[]`: los CU nombrados en `puede` del actor que existen como `CU` en `byId`, **unidos** a los CU
  cuyo `actor === nombre`, en el orden del modelo (`this.casos`), sin repetir.
- `puedeLibreDeActor(nombre: string): string[]`: los elementos de `puede` del actor que **no** son ningún id conocido de `byId` (texto libre).
- `operacionesSueltasDeActor(nombre: string): Operacion[]`: las `acciones` con `actor === nombre` que **no** lanza ningún paso de los
  casos de `casosDeActor(nombre)` (un paso con `accion: { entidad, nombre }` lanza la operación cuya `key` es `entidad.nombre`).
- `coberturaDeReq(rid: string): Cobertura`: `casos` = `casosDeReq`, `operaciones` = `accionesDeReq`, `reglas` = `reglasDeReq`.
- `requisitosSinCubrir(): Requisito[]`: los de prioridad `imprescindible` cuya cobertura está vacía por completo (ni casos, ni
  reglas, ni operaciones).
- `reglasDeTipo(tipo: TipoRegla): Regla[]`: `this.reglas` filtradas.
- `operacionesPermitidasDe(entidad: string): Operacion[]`: `operacionesDe(entidad)` sin las `no` ni las `implicita` (para «N operaciones»).
- `diagramasDe(tipo: 'entidades' | 'pantallas'): DiagramaVista[]`: los declarados en `this.diagramas[tipo]` con `items` filtrados a lo
  que existe (entidades: `this.entidad(n)`; pantallas: ids de `this.breadboard()`) y `faltan` con el resto, **y siempre al final** el
  completo (`completo: true`, `items` = todo lo que existe, `faltan: []`). Nombre del completo: «Diagrama completo» si hay declarados,
  y «Todas las entidades» / «Todas las pantallas» si no. `sub` con `cuantos()` de `referencias.ts` («N entidad|entidades»,
  «N pantalla|pantallas»).

Usa los helpers que ya hay (`cuantos`, `lista`, `byId`…). `ruleOwner` se mantiene (delega en `propietarioDeRegla`).

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `diagramasDe(tipo, all, uno, varios)`, `covOf`/`covHtml`, el cálculo de `noCov` en la vista
`requisitos`, `resumen(a)`/`cus`/`ops`/`libre` en la vista `actores`, `reglasTipo` y `M.operacionesDe(e)` filtrado en la vista
`entidades` (el sub «N campos · M operaciones»). `hs-core.js`: `HS.ruleOwner`.

## Criterios de aceptación

- Los métodos existen con esas firmas y no cambia ningún método existente.
- `ng build` sin errores y los tests existentes (los hay de `revision`, etc.) siguen pasando.

## Tests esperados

(Los escribe el paso de tests.) `core/spec/modelo.spec.ts`, **construyendo un `Especificacion` con un `SpecJson` mínimo escrito en el test**
(2 actores, 3 requisitos, 2 entidades con operaciones y reglas, 2 casos de uso con pasos que lanzan operaciones, 2 pantallas y un
diagrama de entidades que nombra una entidad inexistente). Casos:

- `casosDeActor` (por `puede` y por `actor`, sin duplicados), `puedeLibreDeActor`, `operacionesSueltasDeActor` (excluye las lanzadas
  por un paso).
- `coberturaDeReq` y `requisitosSinCubrir` (un imprescindible cubierto solo por una operación **no** está sin cubrir).
- `reglasDeTipo`, `operacionesPermitidasDe` (excluye `no` e implícitas), `propietarioDeRegla` (entidad, operación y pantalla).
- `diagramasDe('entidades')`: orden, `faltan`, completo al final y su nombre con y sin diagramas declarados; `diagramasDe('pantallas')`.

## Fuera de alcance de la tarea

Cambiar el constructor, los índices, los revisables o las huellas; añadir métodos de otras tareas; tocar `referencias.ts`.

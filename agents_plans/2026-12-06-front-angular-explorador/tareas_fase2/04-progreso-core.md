---
description: Tarea 04 de la Fase 2 - recuento de progreso en core/revision (RevisionService.cuenta, gruposProgreso puro y ProgresoService con los grupos Contexto, Entidades, Pantallas, Casos de uso y Pendiente) y vacía vista.revisado del spec.json de ejemplo.
---

# 04 · Progreso: recuento, grupos y spec de ejemplo

## Objetivo

La vista Progreso enseña, por grupos y por tipos de pieza, cuántas están revisadas. Falta la lógica: `RevisionService.progreso()` cuenta
el subárbol de una clave (sirve para los contadores de las listas), pero la rueda de cada tipo cuenta **solo el check propio** de cada
pieza y distingue las «cambiadas». Hacer: un método en `RevisionService`, una función pura que construye los grupos y un servicio que
los cuenta. Además, partir sin marcas de revisado en el `spec.json` de ejemplo (decisión del usuario).

## Ficheros a crear o modificar

- Modificar `front/src/app/core/revision/revision.service.ts` (**código de la Fase 0**): añadir `cuenta()`; no cambiar lo demás.
- Crear `front/src/app/core/revision/progreso-grupos.ts` (puro) y `front/src/app/core/revision/progreso.service.ts`.
- Modificar `front/public/api/spec.json`: dejar `vista.revisado` como `{}` (no tocar nada más: `posiciones` y `pendiente` se quedan).
- Specs (los escribe el paso de tests): `progreso-grupos.spec.ts`, `progreso.service.spec.ts` y ampliar o crear
  `revision.service.spec.ts` para `cuenta()`.

## Contrato

```ts
// revision.service.ts
export interface Cuenta { ok: number; cambio: number; no: number; total: number; falta: number; } // falta = cambio + no
/** Cuenta una a una las claves (solo el check propio de cada una; una clave desconocida cuenta como «no»). */
cuenta(keys: string[]): Cuenta;

// progreso-grupos.ts  (puro: solo importa de ./claves-vista y ../spec)
export interface TipoProgreso { nombre: string; vista: IdVista; claves: string[]; pendiente?: boolean; }
export interface GrupoProgreso { nombre: string; tipos: TipoProgreso[]; }
/** Los grupos de la vista Progreso. Se descartan los tipos sin claves y los grupos sin tipos. */
export function gruposProgreso(m: Especificacion): GrupoProgreso[];

// progreso.service.ts  (providedIn root; inyecta SpecService, RevisionService, PendienteService)
export interface TipoContado extends TipoProgreso { cuenta: Cuenta; }
export interface GrupoContado { nombre: string; tipos: TipoContado[]; cuenta: Cuenta; }
readonly grupos: Signal<GrupoContado[]>;   // computed: [] mientras no hay modelo
readonly total: Signal<Cuenta>;            // suma de todos los tipos de todos los grupos
```

### Grupos y claves (de `PROG_GRUPOS` del prototipo; `vista` es el `IdVista` a la que lleva)

| Grupo | Tipo (nombre) | vista | Claves |
|-------|---------------|-------|--------|
| Contexto | Contexto | `contexto` | `seccion:Resumen`, `seccion:Problema` (solo las que existan en `m.revisables`) |
| Contexto | Actores | `actores` | `actor:<nombre>` |
| Contexto | Requisitos | `requisitos` | id de cada R |
| Entidades | Entidades | `entidades` | `entidad:<nombre>` |
| Entidades | Restricciones (RES) | `reglas` | ids de las reglas RES |
| Entidades | Campos calculados (CC) | `reglas` | ids de las CC |
| Entidades | Operaciones | `entidades` | `accion:<key>` de **todas** las `m.operacionesDe(e)` de cada entidad (incluidas las no permitidas) |
| Entidades | Validaciones (VAL) | `reglas` | ids de las VAL |
| Entidades | Reglas de negocio (RN) | `reglas` | ids de las RN |
| Entidades | Estados | `estados` | `estados:<entidad>` |
| Entidades | Diagramas de entidades | `diagramas-entidades` | `claveDiagrama('entidades', d)` de cada `m.diagramasDe('entidades')` (es la tarea 02: el completo lleva `diagrama:entidades`) |
| Pantallas | Pantallas | `pantallas` | id de cada P |
| Pantallas | Comportamiento de la vista (RUI) | `reglas` | ids de las RUI |
| Pantallas | Diagramas de pantallas | `diagramas-pantallas` | `claveDiagrama('pantallas', d)` de cada `m.diagramasDe('pantallas')` |
| Casos de uso | Casos de uso | `casos` | id de cada CU |
| Casos de uso | Dibujos de flujo | `casos` | `flujo:<CU>` |
| Casos de uso | Escenarios | `casos` | id de cada ESC |
| Pendiente | Supuestos y preguntas | `pendiente` | id de cada S y Q (`pendiente: true`) |

`claveDiagrama` ya existe en `claves-vista.ts`. Como la tarea 02 corre en paralelo, si `m.diagramasDe` aún no existe, **no** esperar:
construir los diagramas aquí a partir de `m.diagramas.<tipo>` más el completo (`{ nombre, completo: true }`) y dejar un comentario.
El nombre exacto del tipo («Restricciones (RES)», etc.) es el de la tabla.

Estado de una clave: `pendiente: true` → `PendienteService.enviado(item) ? 'ok' : 'no'` (nunca `cambio`); si no, `RevisionService.estado(clave) ?? 'no'`.
`ProgresoService` hace el recuento con `cuenta()` y con el pendiente aparte (reutilizando la misma forma `Cuenta`). `cuenta` de un grupo =
suma de las de sus tipos.

## Referencia del prototipo

`A-explorador.html`: `PROG_GRUPOS`, `estadoItem`, `cuenta`, `todosItems` (≈ líneas 706-760); `hs-core.js`: `installRevision` (ya
portado en `RevisionService`).

## Criterios de aceptación

- `gruposProgreso(m)` devuelve los 5 grupos con los tipos de la tabla (los vacíos se omiten) y las claves **existen** en
  `m.revisables` (salvo las de pendiente).
- `RevisionService.cuenta` no cuenta el subárbol (a diferencia de `progreso`) y no cambia `progreso`, `toggle` ni lo demás.
- `public/api/spec.json` sigue siendo JSON válido, con `vista.revisado` igual a `{}`.

## Tests esperados

(Los escribe el paso de tests.)
- `revision.service.spec.ts`: `cuenta` con claves en `ok`, `cambio`, `no` y desconocida; `falta`; que no suma hijos.
- `progreso-grupos.spec.ts`: con un `Especificacion` mínimo, tipos y claves de cada grupo, tipos vacíos omitidos, la vista de cada tipo.
- `progreso.service.spec.ts`: con `RevisionService` y `PendienteService` falsos, `grupos()` y `total()` (pendientes enviados cuentan `ok`).

## Fuera de alcance de la tarea

Componentes de progreso (tareas 16 y 17), la exportación (05), cambiar el cálculo de huellas o `progreso()`.

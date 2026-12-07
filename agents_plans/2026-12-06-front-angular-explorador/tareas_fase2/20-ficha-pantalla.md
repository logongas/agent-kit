---
description: Tarea 20 de la Fase 2 - features/pantalla/componentes/ficha-pantalla (mlt-ficha-pantalla) con mlt-accion-pantalla y mlt-alternativa - la ficha de una pantalla con sus datos, un boceto por pestaña, pendiente, qué se puede hacer aquí (con alternativas y reglas) y cómo se comporta (RUI).
---

# 20 · `mlt-ficha-pantalla`, `mlt-accion-pantalla` y `mlt-alternativa`

## Objetivo

Port de `pantallaDetalle(id)`, `altParts` y `altEl`: la ficha de una pantalla. Se usa en `/pantallas` y, en la Fase 4, en el diálogo de 1280 px del
diagrama de pantallas.

## Ficheros a crear

- `front/src/app/features/pantalla/componentes/ficha-pantalla/ficha-pantalla.{ts,html,spec.ts}`
- `front/src/app/features/pantalla/componentes/accion-pantalla/accion-pantalla.{ts,html,spec.ts}`
- `front/src/app/features/pantalla/componentes/alternativa/alternativa.{ts,html,spec.ts}` y `alternativa-partes.ts` (+ `.spec.ts`, función pura)

## Contrato

### `alternativa-partes.ts` (puro)

```ts
export interface PartesAlternativa { cond: string; res: string; mensajes: string[]; a: string | null /* pantalla destino */; }
export function partesDeAlternativa(texto: string, pantallaActual: string): PartesAlternativa;
```
`texto` es el del paso alternativo (`Paso.text`). `cond` = lo anterior a `->`; `res` = lo posterior, **sin** el `P-nn` inicial; `mensajes` = los textos entre comillas
dobles (`"…"`), que se quitan de `res` junto con el `:` previo; `a` = el `P-nn` inicial de lo posterior, salvo que sea la propia `pantallaActual` (entonces `null`).
Sin `->`, `cond` es todo el texto y el resto vacío.

### `mlt-alternativa` (`Alternativa`)

`paso = input.required<Paso>()`, `pantalla = input.required<string>()`, `caso = input.required<string>()` (id del CU). Raíz con `[attr.data-ask]`
`«alternativa <n> de <caso>»`. Contenido: un `mlt-contador [forma]="'pildora'"` «Si» + `cond` en negrita (enlazado); si hay `res` o `a`: `res` (texto) y, si hay `a`,
« → » + `mlt-ref [id]="a"`; un `mlt-llamada [cita]="true"` por mensaje.

### `mlt-accion-pantalla` (`AccionPantalla`)

`accion = input.required<AccionEnPantalla>()` donde `AccionEnPantalla = ReturnType<Especificacion['accionesEnPantalla']>[number]` (`{caso, paso, alts, reglas, accion}`),
`pantalla = input.required<string>()`. Raíz `[attr.data-ask]` `«acción «<texto del paso sin ' -> P-nn'>» (paso <n> de <caso.id>)»`. Cabecera (`l-extremo`): el texto del
paso (enlazado, sin el ` -> P-nn` final) y a la derecha `mlt-ref [id]="caso.id"`; si hay `accion` (la operación que lanza): `mlt-operacion [operacion] [conEntidad]="true" [sinId]="true"`;
las `reglas` con un `mlt-regla-fila` cada una; las `alts` con un `mlt-alternativa`.

### `mlt-ficha-pantalla` (`FichaPantalla`) — inyecta `SpecService`

`pantalla = input.required<Pantalla>()`. Raíz `[attr.data-ask]` `«pantalla <id> · <nombre>»`. `mlt-dos-paneles`:

- Cabecera: `mlt-revision-check [clave]="pantalla().id"`, `mlt-ref [id]` y `mlt-titulo [nivel]="2" [titulo]="nombre"`.
- **Izquierda**:
  - «Datos» (`mlt-etiqueta-seccion`, `data-ask` `«datos de <id>»`): un `mlt-chip [tono]="'oscuro'" [enlace]="rutaDeEntidad(e.nombre)" [iconoFinal]="'arrow_forward'"` por cada entidad de `m.datosDePantalla(id)`
    (`titulo` «Ver la entidad X», `data-ask` `«entidad X»`).
  - Un boceto por cada `vistasDePestanas(pantalla)`: `mlt-wireframe [pantalla]="vista"` (grande) con `data-ask` `«pestaña X»` si la tiene; sin filas: `mlt-nota` «Sin boceto».
  - «Pendiente» (`data-ask` `«pendiente de <id>»`): por cada `m.pendienteDePantalla(id)`, `mlt-texto-enlazado` con `«<id> <texto>»`.
- **Derecha** (`data-ask` `«acciones en <id>»`): `mlt-etiqueta-seccion` «Qué puedes hacer aquí» y un `mlt-accion-pantalla` por cada `m.accionesEnPantalla(id)`; si no hay:
  `mlt-nota` «Ningún caso de uso pasa por esta pantalla.». Si `pantalla.ui.length`: bloque `data-ask` `«reglas de la pantalla <id>»` con `mlt-etiqueta-seccion` «Cómo se comporta
  esta pantalla» y un `mlt-regla-fila` por RUI.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `pantallaDetalle`, `altParts`, `altEl` (≈ líneas 1069-1115), vista `pantallas` en `RENDER` (≈ 866); `.ent-chip`, `.acc`, `.scr-alt`,
`.sec-t`. Capturas `A-explorador_pantallas-P-04.png`, `A-explorador_pantallas-P-02.png`, `A-explorador_pantallas-P-05.png`.

## Criterios de aceptación

- Los chips de datos, las etiquetas, los contadores y las llamadas son los genéricos de `shared/ui`; las reglas y operaciones, los de la tarea 10.
- `partesDeAlternativa` separa condición, resultado, destino y mensajes; una alternativa que vuelve a la propia pantalla no enseña destino.
- La ficha no navega ni abre diálogos.

## Tests esperados

(Los escribe el paso de tests; `SpecService` falso con `Especificacion` mínimo; `RevisionService` falso; `provideRouter([])`.)
- `alternativa-partes.spec.ts`: con y sin `->`, con mensajes entre comillas, destino igual a la pantalla actual, destino distinto.
- Specs de cada componente: se crean; `alternativa` pinta «Si» y la referencia destino; `accion-pantalla` con y sin operación y con alternativas; `ficha-pantalla`:
  un boceto por pestaña, datos como chips con enlace, «Sin boceto», «Ningún caso de uso pasa por esta pantalla.», bloque RUI solo con `ui`, los `data-ask`.

## Fuera de alcance de la tarea

El diálogo (Fase 4); la lista de pantallas (página); estilos.

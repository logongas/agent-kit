---
description: Tarea 19 de la Fase 2 - features/entidad/componentes/ficha-entidad (mlt-ficha-entidad), la ficha de una entidad con su cabecera, tabla de campos con el tipo enlazado a los estados, relaciones como campos, restricciones, campos calculados y sus operaciones, para la vista Entidades y el diálogo de los diagramas.
---

# 19 · `mlt-ficha-entidad`

## Objetivo

Port de `entidadDetalle(e)`: la ficha de una entidad. Se usa en `/entidades` (dentro del panel) y, en la Fase 4, en el diálogo del diagrama.

## Ficheros a crear

- `front/src/app/features/entidad/componentes/ficha-entidad/ficha-entidad.{ts,html,spec.ts}`
- `front/src/app/features/entidad/componentes/ficha-entidad/filas-campos.ts` (+ `.spec.ts`): función pura.

## Contrato

```ts
// mlt-ficha-entidad (class FichaEntidad) — inyecta SpecService
readonly entidad = input.required<Entidad>();
readonly enDiagrama = input(false);      // las relaciones enlazan a /diagramas-entidades/<destino> en vez de /entidades/<destino>
```

Estructura:

- Raíz con `[attr.data-ask]="'entidad ' + nombre"`. `mlt-dos-paneles [ask]`.
- Cabecera: `mlt-revision-check [clave]="'entidad:' + nombre"` y `mlt-titulo [nivel]="2" [titulo]="nombre"`.
- **Panel izquierdo**: `descripcion` con `mlt-texto-enlazado` (destacado); `mlt-tabla` con `[conTarjeta]="false"` y tres `mlt-columna` (Campo `destacada`, Tipo, Notas) y
  plantilla de celda; después `mlt-grupo-reglas tipo="res" [reglas]="entidad().restricciones"` y `tipo="cc" [reglas]="entidad().calculados"`.
- **Panel derecho** (raíz con `[attr.data-ask]="'acciones de ' + nombre"`): `mlt-etiqueta-seccion` «Operaciones básicas» + un `mlt-operacion [sinId]="true"` por cada operación de
  `m.operacionesDe(nombre)` cuyo nombre está en `CRUD`; si hay otras (`!CRUD.includes`), `mlt-etiqueta-seccion` «Otras operaciones» y las suyas (`[sinId]`).

### `filas-campos.ts` (puro)

```ts
export interface FilaCampo {
  nombre: string;              // campo o relación (minúscula inicial, plural si la cardinalidad es N)
  tipo: string; mods: string;  // texto del tipo y de los modificadores unidos por ' · '
  tipoEnlace?: string[];       // ruta si el tipo es un enlace (campo de estado → /estados/<entidad>; relación → entidad destino)
  tipoTexto?: string;          // «Enumerado EstadoCuenta», «Lista de Movimientos», o el nombre de la entidad destino
  notas: string;               // texto de notas (con referencias enlazables) o, en el campo de estado, los valores del enum
  reglasExtra: string[];       // ids de las reglas del campo que no están ya en la nota (m.reglasExtraDe)
  relacion: boolean;
}
export function filasDeCampos(m: Especificacion, e: Entidad, enDiagrama: boolean): FilaCampo[];
```

Reglas (del prototipo):
- Campo normal: `tipo` = `c.tipo`, `mods` = `c.mods.join(' · ')`, `notas` = `c.nota`, `reglasExtra` = `m.reglasExtraDe(e.nombre, c).map(r => r.id)`.
- Campo de estado (`m.campoDeEstado(e.nombre) === c.nombre`): `tipoTexto` «Enumerado Estado<Entidad>», `tipoEnlace` = `rutaDeEstados(e.nombre)`, `notas` = los valores
  del enum (`c.tipo` sin `enum(` y `)`, separados por «, »).
- Relación (una fila por `e.relaciones`): `nombre` = verbo/destino en minúscula inicial (plural con `plural()` si la cardinalidad es `N` o `..[2-9]` o `..N`),
  `tipoTexto` = «Lista de <Plural>» si hay varios o el destino, `tipoEnlace` = `rutaDeEntidad(destino)` (o `rutaDeDiagrama('entidades', destino)` con `enDiagrama`),
  `mods` = «obligatorio» (card `1`), «opcional» (`0..1`) o la cardinalidad con `..N`→« o más» y `..`→« a », `notas` vacío.

La plantilla pinta `tipoEnlace` como `mlt-chip [enlace]` (mono) y `tipo` como `mlt-chip [mono]="true"`; los `mods` en una `mlt-nota`; `reglasExtra` y las referencias
de `notas` con `mlt-texto-enlazado` y `mlt-ref`.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): `entidadDetalle(e)` (≈ líneas 1036-1068), `hrefEntidad`, y la vista `entidades` en `RENDER` (≈ 838-842).
`.ftable`, `.type`, `.type-ent`, `.mod`, `.rel-row`, `.sec-t`. Capturas `A-explorador_datos-Cuenta.png`, `A-explorador_datos-Transferencia.png`, `A-explorador_datos-Retencion.png`.

## Criterios de aceptación

- El campo que guarda el estado enlaza a `/estados/<Entidad>`; las relaciones salen como filas de la tabla.
- La ficha no repite HTML de chips, tablas ni etiquetas de sección: usa los genéricos.
- No navega ni abre diálogos.

## Tests esperados

(Los escribe el paso de tests; `SpecService` falso con `Especificacion` mínimo; `RevisionService` falso; `provideRouter([])`.)
- `filas-campos.spec.ts`: campo normal con mods y regla extra; campo de estado; relación 1, 0..1, 0..N y 1..N; `enDiagrama`.
- `ficha-entidad.spec.ts`: se crea; una fila por campo y por relación; operaciones básicas y «Otras operaciones» solo si las hay; los `data-ask`.

## Fuera de alcance de la tarea

El diálogo (Fase 4); la lista de entidades (página); estilos.

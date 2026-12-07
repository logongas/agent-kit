---
description: Tarea 12 de la Fase 3 - página Requisitos (features/requisito/paginas) con la vista partida por prioridad, la cobertura de cada requisito y el destacado de R-nn al llegar, y requisito.routes.ts.
---

# 12 · Página Requisitos

## Objetivo

`/requisitos[/:id]`: lista de las tres prioridades a la izquierda y, a la derecha, los requisitos de la elegida con lo que los cubre. `:id` es una prioridad
(`imprescindible`, `deseable`, `fuera-de-alcance`) o un `R-nn` (se elige su prioridad y se hace `flash` de su fila).

## Ficheros a crear

- `front/src/app/features/requisito/paginas/requisito.routes.ts`
- `front/src/app/features/requisito/paginas/requisito-pagina/requisito-pagina.{ts,html,spec.ts}`
- `front/src/app/features/requisito/paginas/requisito-pagina/prioridades.ts` (+ `prioridades.spec.ts`, lo escribe el paso de tests)

## Contrato

```ts
// requisito.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('id'), title: 'Requisitos', loadComponent: () => import('./requisito-pagina/requisito-pagina').then((m) => m.RequisitoPagina) }];

// prioridades.ts  (TS puro)
export interface GrupoPrioridad {
  clave: 'imprescindible' | 'deseable' | 'fuera-de-alcance';   // la clave de la lista y de la URL
  prioridad: string;                                            // el valor de Requisito.prioridad: 'imprescindible' | 'deseable' | 'fuera de alcance'
  nombre: string;                                               // 'Imprescindibles' | 'Deseables' | 'Fuera de alcance'
  que: string;                                                  // 'tienen que estar cubiertos' | 'se hacen si da tiempo' | 'no se hacen en esta versión'
  requisitos: Requisito[];
}
export function gruposDePrioridad(m: Especificacion): GrupoPrioridad[];                 // siempre los tres, en ese orden
/** `id` puede ser una clave de grupo o un `R-nn`; devuelve el grupo activo (el primero si no se reconoce) y el id a destacar (`R-nn` o `null`). */
export function resolverPrioridad(m: Especificacion, id: string | null | undefined): { grupo: GrupoPrioridad; destacar: string | null };
```

`RequisitoPagina` (sin selector): inyecta `SpecService` (`spec`) y `FlashService` (tarea 01); `readonly id = input<string>();`;
`grupos = computed(() => gruposDePrioridad(spec.m))`; `resolucion = computed(() => resolverPrioridad(spec.m, this.id()))`;
`effect(() => this.flash.destacar(this.resolucion().destacar))`; `sinCubrir = computed(() => spec.m.requisitosSinCubrir().length)`.

Plantilla (esquema):

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Requisitos">Qué tiene que cumplir el sistema y <b>qué lo cubre</b>: casos de uso, operaciones y reglas. … (texto completo del prototipo) … Elige una prioridad en la lista.</mlt-titulo>
  <mlt-vista-partida [seleccion]="resolucion().grupo.clave" ask="lista de prioridades de requisito">
    @for (g of grupos(); track g.clave) {
      <mlt-vista-partida-item [clave]="g.clave" [titulo]="g.nombre" [sub]="cuantos(g.requisitos.length, 'requisito') + ' · ' + g.que"
          [enlace]="['/requisitos', g.clave]" [ask]="'requisitos: ' + g.nombre.toLowerCase()">
        <mlt-revision-progreso progreso [claves]="idsDe(g)" />
      </mlt-vista-partida-item>
    }
    <!-- panel -->
    <mlt-cabecera-panel [titulo]="grupo.nombre" [ask]="'requisitos: ' + grupo.nombre.toLowerCase()">
      @if (grupo.clave === 'imprescindible') { sinCubrir>0 ? <mlt-chip tono="peligro">N imprescindibles sin cubrir</mlt-chip> : <mlt-nota>todos los imprescindibles están cubiertos</mlt-nota> }
    </mlt-cabecera-panel>
    @if (grupo.requisitos.length) { <mlt-tarjeta> @for (r …) { <mlt-requisito-fila [requisito]="r" /> } </mlt-tarjeta> } @else { <mlt-nota>No hay requisitos con esta prioridad.</mlt-nota> }
  </mlt-vista-partida>
</mlt-pagina>
```

- `cuantos` viene de `core/spec/referencias.ts`. `mlt-requisito-fila` ya pone `id="R-nn"`, el check y la cobertura (Fase 2).
- Verificar que un `<mlt-vista-partida-item>` dentro de `@for` se proyecta en la lista (un único elemento raíz por iteración) y que el panel cae en el área del panel.
- Poner el panel (`cabecera-panel` + tarjeta) dentro de un `div` con `l-flex l-flex--direction-column l-flex--gap-2` si hace falta separarlos.

## Referencia del prototipo

`A-explorador.html`: `head('Requisitos', …)` (línea 818) y `RENDER.requisitos` (≈ 816-836), `covOf`/`covHtml` (≈ 398-399), `OPEN.requisitos` (≈ 1116). Capturas `A-explorador_requisitos.png`.

## Criterios de aceptación

- `/requisitos` elige «Imprescindibles»; `/requisitos/deseable` elige «Deseables»; `/requisitos/R-05` elige la prioridad de R-05 y destaca su fila; una clave desconocida elige la primera.
- Pasar de un grupo a otro **no recrea** la página.
- El aviso «N imprescindibles sin cubrir» solo sale en Imprescindibles.

## Tests esperados

`prioridades.spec.ts` (grupos y los casos de `resolverPrioridad`: clave, `R-nn`, id desconocido, `undefined`); `requisito-pagina.spec.ts` se crea con `setInput('id', 'R-01')` con `{ m }`, falsos de `RevisionService` y `FlashService`, `provideRouter([])`.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22); el estilo.

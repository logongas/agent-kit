---
description: Tarea 16 de la Fase 3 - página Pantallas (features/pantalla/paginas) con la vista partida por pantalla y mlt-ficha-pantalla, y pantalla.routes.ts.
---

# 16 · Página Pantallas

## Objetivo

`/pantallas[/:id]`: lista de pantallas (chip `P-nn` + nombre + los casos de uso donde salen) y, a la derecha, `mlt-ficha-pantalla` de la elegida.

## Ficheros a crear

- `front/src/app/features/pantalla/paginas/pantalla.routes.ts`
- `front/src/app/features/pantalla/paginas/pantalla-pagina/pantalla-pagina.{ts,html,spec.ts}`
- `front/src/app/features/pantalla/paginas/pantalla-pagina/resumen-pantalla.ts` (+ `resumen-pantalla.spec.ts`)

## Contrato

```ts
// pantalla.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('id'), title: 'Pantallas', loadComponent: () => import('./pantalla-pagina/pantalla-pagina').then((m) => m.PantallaPagina) }];

// resumen-pantalla.ts (TS puro)
/** Los ids de los casos de uso donde sale la pantalla, separados por coma, o «ningún caso de uso». */
export function resumenDePantalla(m: Especificacion, p: Pantalla): string;   // m.casosDePantalla(p.id).map((c) => c.id).join(', ') || 'ningún caso de uso'
```

`PantallaPagina`: `readonly id = input<string>();` `activa = computed(() => elegir(spec.m.pantallas, id(), (p) => p.id))`.

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Pantallas"><b>Elige una pantalla en la lista</b> para ver su boceto, los datos que usa y, sobre todo, <b>qué se puede hacer en ella</b>: cada paso de caso de uso que ocurre en ella, con sus reglas y sus alternativas. Para ver cómo se va de una a otra, ve a «Diagramas de pantallas».</mlt-titulo>
  <mlt-vista-partida [seleccion]="activa()?.id ?? null" ask="lista de pantallas">
    @for (p of spec.m.pantallas; track p.id) {
      <mlt-vista-partida-item [clave]="p.id" [titulo]="p.nombre" [sub]="resumen(p)" [enlace]="rutaDePantalla(p.id)" [ask]="'pantalla ' + p.id + ' · ' + p.nombre">
        <mlt-revision-progreso progreso [claves]="[p.id]" />
        <mlt-chip-tipo tipo="P">{{ p.id }}</mlt-chip-tipo>
      </mlt-vista-partida-item>
    }
    @if (activa(); as p) { <mlt-ficha-pantalla [pantalla]="p" /> } @else { <mlt-nota>No hay nada que mostrar.</mlt-nota> }
  </mlt-vista-partida>
</mlt-pagina>
```

- El chip va como contenido proyectado por defecto del item (sale antes del `sub`, después del título: comprobarlo en `vista-partida-item.html`; si el orden visual no encaja con el prototipo, anotarlo para la Fase 5 sin tocar el componente).
- `mlt-chip-tipo` es de la tarea 06 (sin interacción: dentro de un `<a>`).
- `mlt-ficha-pantalla` (Fase 2): datos (chips de entidad que enlazan a `/entidades/<nombre>`), bocetos por pestaña, pendiente, «Qué puedes hacer aquí» y «Cómo se comporta esta pantalla».

## Referencia del prototipo

`A-explorador.html`: `head('Pantallas', …)` (línea 867), `RENDER.pantallas` (≈ 867-872), `pantallaDetalle` (≈ 1069). Capturas `A-explorador_pantallas.png`.

## Criterios de aceptación

- `/pantallas` elige la primera; `/pantallas/P-03` la suya; un id desconocido, la primera. Cambiar de pantalla no recrea la página.
- Desde un chip `P-03` de cualquier sitio (`rutaDeReferencia`) se llega a esta página con la pantalla elegida.

## Tests esperados

`resumen-pantalla.spec.ts` (con casos y sin ellos); `pantalla-pagina.spec.ts` se crea con `setInput('id', 'P-01')`, `{ m }`, falsos de revisión, `provideRouter([])`.

## Fuera de alcance de la tarea

Registrar la ruta (tarea 22).

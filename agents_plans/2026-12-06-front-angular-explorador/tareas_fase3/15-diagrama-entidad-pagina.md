---
description: Tarea 15 de la Fase 3 - página Diagramas de entidades (features/diagrama-entidad/paginas) con la lista de diagramas, mlt-diagrama-entidades, colocación automática y la URL del detalle por ?entidad=, y diagrama-entidad.routes.ts.
---

# 15 · Página Diagramas de entidades

## Objetivo

`/diagramas-entidades[/:diagrama][?entidad=Nombre]`: lista de diagramas (los declarados en la spec y el completo, al final) y, a la derecha, el diagrama elegido, que se puede
arrastrar. **Pulsar una entidad navega a `?entidad=<nombre>`** y la deja resaltada; el diálogo con su ficha es de la Fase 4.

## Ficheros a crear

- `front/src/app/features/diagrama-entidad/paginas/diagrama-entidad.routes.ts`
- `front/src/app/features/diagrama-entidad/paginas/diagrama-entidad-pagina/diagrama-entidad-pagina.{ts,html,spec.ts}`

## Contrato

```ts
// diagrama-entidad.routes.ts
export const routes: Routes = [{ matcher: matcherParametro('diagrama'), title: 'Diagramas de entidades', loadComponent: () => import('./diagrama-entidad-pagina/diagrama-entidad-pagina').then((m) => m.DiagramaEntidadPagina) }];
```

`DiagramaEntidadPagina` (sin selector; inyecta `SpecService`, `Router`):

- `readonly diagrama = input<string>();` y `readonly entidad = input<string>();` (el segundo llega del queryParam `entidad`).
- `diagramas = computed(() => spec.m.diagramasDe('entidades'))`.
- `activo = computed(() => diagramaActivo(spec.m, 'entidades', this.diagrama(), this.entidad()))` (tarea 04).
- `clavePosiciones = computed(() => clavePosicionesDiagrama('entidades', activo()))` (tarea 05).
- `readonly lienzo = viewChild(DiagramaEntidades)` y `afterRenderEffect(() => this.lienzo()?.resaltar(this.entidad() ?? null))` (resalta la entidad de la URL; sin `?entidad` quita el resaltado).
- `abrirDetalle(nombre: string)`: `void this.router.navigate(rutaDeDiagrama('entidades', this.activo().nombre), { queryParams: parametrosDeDetalle('entidades', nombre) })`.

```html
<mlt-pagina>
  <mlt-titulo [nivel]="1" titulo="Diagramas de entidades">Qué información guarda el sistema y cómo se relaciona. … (texto completo del prototipo) … El punto indica que el campo tiene una regla (se calcula o se valida).</mlt-titulo>
  <mlt-vista-partida [seleccion]="activo().nombre" ask="lista de diagramas de entidades">
    @for (d of diagramas(); track d.nombre) {
      <mlt-vista-partida-item [clave]="d.nombre" [titulo]="d.nombre" [sub]="d.sub" [enlace]="rutaDeDiagrama('entidades', d.nombre)" [ask]="'diagrama ' + d.nombre">
        <mlt-revision-progreso progreso [claves]="clavesDeDiagrama('entidades', d)" />
      </mlt-vista-partida-item>
    }
    <mlt-cabecera-panel [titulo]="activo().nombre" [clave]="claveDiagrama('entidades', activo())" [sinTotal]="true">
      <mlt-colocacion-automatica [clave]="clavePosiciones()" />
    </mlt-cabecera-panel>
    <mlt-diagrama-entidades [diagrama]="activo()" (entidadPulsada)="abrirDetalle($event)" />
  </mlt-vista-partida>
</mlt-pagina>
```

- `claveDiagrama` y `clavesDeDiagrama` son de `core/revision/claves-vista.ts` (tarea 05); `d.sub` ya es «N entidades».
- `mlt-diagrama-entidades` ya pinta el aviso «⚠️ No existe en la spec: …» de `diagrama.faltan`, no repetirlo en la página.
- El diagrama completo es el último y se llama «Diagrama completo» (o «Todas las entidades» si no hay declarados): su nombre va en la URL (el router lo codifica).
- Si la URL trae `?entidad=X` y X no sale en el diagrama nombrado, `diagramaActivo` elige el primero que la contenga (sin redirigir; la URL se queda como está).
- La página **no** abre ningún diálogo ni inyecta `MatDialog`.

## Referencia del prototipo

`A-explorador.html`: `head('Diagramas de entidades', …)` (línea 845), `RENDER['diagramas-entidades']` (≈ 844-866), `diagramView` (≈ 477-505), `OPEN['diagramas-entidades']` (≈ 1144) y `showIn` (≈ 1023). Capturas `A-explorador_diagramas-entidades.png`.

## Criterios de aceptación

- Sin segmento se elige el primer diagrama; con `/diagramas-entidades/<nombre>` ese; cambiar de diagrama no recrea la página.
- Arrastrar una entidad guarda posiciones y aparece «↺ Colocación automática» (con la misma clave que usa el diagrama); pulsarlo vuelve a la colocación automática.
- Pulsar una caja cambia la URL a `?entidad=<nombre>` y esa entidad queda resaltada; recargar con esa URL la resalta.

## Tests esperados

`diagrama-entidad-pagina.spec.ts`: se crea con `setInput('diagrama', …)` y con `setInput('entidad', …)`; `{ m }` con dos diagramas; falsos de `RevisionService`, `PosicionesService`; `provideRouter([])`; `abrirDetalle` llama a `Router.navigate` con la ruta y los queryParams esperados.

## Fuera de alcance de la tarea

El diálogo `dialogo-entidad` (Fase 4); registrar la ruta (tarea 22).

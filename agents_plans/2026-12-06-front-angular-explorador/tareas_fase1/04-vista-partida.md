---
description: Tarea 04 de la Fase 1 - mlt-vista-partida y mlt-vista-partida-item, la lista a la izquierda y el panel a la derecha de casi todas las vistas, con selección que viene de la ruta.
---

# 04 · `mlt-vista-partida` y `mlt-vista-partida-item`

## Objetivo

La disposición «lista a la izquierda, panel a la derecha» del `splitView`/`diagramView` del prototipo, como componentes
genéricos. La página coloca un item por elemento y el panel; la selección viene de la ruta (input).

## Ficheros a crear o modificar

- `front/src/app/shared/ui/layout/vista-partida/vista-partida.ts` / `.html` / `.scss` / `.spec.ts` (es un **layout**: coloca a otros)
- `front/src/app/shared/ui/componentes/vista-partida-item/vista-partida-item.ts` / `.html` / `.spec.ts`

`vista-partida.scss` es un bloque de layout `l-vista-partida` según `agents_wiki/front/sistema-diseno/layout.md`: **solo posición y
tamaño**, nunca colores ni fuentes. Padre `l-vista-partida` y áreas `l-vista-partida__area-lista` y `__area-panel`: rejilla de dos
columnas (lista de ancho fijo y panel `1fr`), lista `position: sticky` y, bajo un ancho de pantalla, una sola columna con la lista
sin `sticky`. El ancho de la lista es un token de diseño `--vista-partida-ancho-lista` con el valor literal (240px) en la cabecera del
bloque (el `l-columns` global no vale: sus columnas son iguales). El item no lleva `.scss`.

## Contrato

**`mlt-vista-partida`** (clase `VistaPartida`):

- Input `seleccion = input<string | null>(null)`: la clave del item activo (viene de la ruta).
- Input `ask = input<string>()`: `[attr.data-ask]` de la lista.
- Proyección: `<ng-content select="mlt-vista-partida-item" />` en la columna de la lista y `<ng-content />` en la del panel.
- Clases: host `l-vista-partida`, `l-vista-partida__area-lista` y `l-vista-partida__area-panel` (layout, no `c-`).
- No tiene lógica de «primer elemento por defecto»: eso lo decide la página (`seleccion = id() ?? primero`).

**`mlt-vista-partida-item`** (clase `VistaPartidaItem`):

- Inputs: `clave = input.required<string>()`, `titulo = input.required<string>()`, `sub = input<string>()`,
  `enlace = input.required<string | unknown[]>()` (se pasa a `routerLink`; lo construye la página, p. ej. `['/entidades', clave]`),
  `ask = input<string>()`.
- Activo: `activo = computed(() => inject(VistaPartida).seleccion() === this.clave())` (inyecta el padre; **el padre no importa
  al item**, así no hay ciclo de imports).
- Plantilla: `<a class="c-vista-partida-item" [routerLink]="enlace()" [class.c-vista-partida-item--activo]="activo()"
  [attr.aria-current]="activo() ? 'page' : null" [attr.data-ask]="ask()">`, dentro: `<ng-content select="[progreso]" />`
  (el progreso de revisado, proyectado por la página), el `titulo`, `<ng-content />` para contenido extra del título (por
  ejemplo un `mlt-ref`) y `<small>` con `sub`.
- Usa `RouterLink` (y `data-key` = `clave`).

Uso previsto en una página (Fase 3):

```html
<mlt-vista-partida [seleccion]="seleccion()" ask="Lista de entidades">
  @for (e of entidades(); track e.nombre) {
    <mlt-vista-partida-item [clave]="e.nombre" [titulo]="e.nombre" [sub]="e.descripcion" [enlace]="['/entidades', e.nombre]">
      <mlt-revision-progreso progreso [claves]="..." />
    </mlt-vista-partida-item>
  }
  <mlt-ficha-entidad ... />
</mlt-vista-partida>
```

## Referencia del prototipo

`/home/logongas/Documentos/desarrollo/human-spec/prototipos/src/A-explorador.html`:

- `splitView`: 441-463 (items `a.split-item` con `href`, progreso, título, `<small>`; `select()` cae al primero si la clave no
  existe; vacío = `<p class="hint">No hay nada que mostrar.</p>`, eso lo pondrá la página con `mlt-nota`).
- CSS aprox. 241-251 (`.split` grid `240px 1fr`, lista `sticky`, `.on`, `small`, `.hs-rev-n` flotando a la derecha, 1 columna bajo
  900 px). Solo informativo: **no se porta CSS en esta fase**.
- `diagramView`: 477-516 (misma estructura; el botón «↺ Colocación automática» y el canvas son de la Fase 2/3).
- `hs-core.js` 549-554 (`revProgress`): lo que se proyecta en `[progreso]`.

## Criterios de aceptación

- `mlt-vista-partida-item` con `clave` igual a `seleccion` del padre lleva `c-vista-partida-item--activo` y `aria-current="page"`;
  si no coincide, no.
- Los items proyectados salen en el área de la lista y el resto del contenido en la del panel.
- `ask` se refleja en `data-ask` (y no hay atributo si no se pasa).
- El item importa de `vista-partida`, nunca al revés; no importa de `core/`, `api/` ni `shared/common/`.

## Tests esperados

- «Se crea» de `VistaPartida` (`setInput('seleccion', 'a')`) y de `VistaPartidaItem` dentro de un host de test con `VistaPartida` y
  `provideRouter([])` (el item necesita `RouterLink`).
- Host de test con dos items: el activo es el de `clave === seleccion`; cambiar `seleccion` cambia el activo.
- Proyección: el contenido con atributo `progreso` aparece dentro del item.

## Fuera de alcance de la tarea

El progreso de revisado en sí (`mlt-revision-progreso`, ya existe), el mensaje de lista vacía, el scroll/`flash` al llegar, el
botón de colocación automática, el canvas de los diagramas y el aspecto (colores del item activo, bordes, contador a la derecha). La rejilla `240px 1fr`, el sticky y el apilado responsive sí son de esta tarea (layout).

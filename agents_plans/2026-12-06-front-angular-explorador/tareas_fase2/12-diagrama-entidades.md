---
description: Tarea 12 de la Fase 2 - features/diagrama-entidad/componentes/diagrama-entidades (mlt-diagrama-entidades), el diagrama de entidades sobre mlt-diagrama con cajas de entidad, verbos y multiplicidad UML, aviso de las que faltan y posiciones guardadas con PosicionesService.
---

# 12 · `mlt-diagrama-entidades`

## Objetivo

Port del render del diagrama de entidades (vista `diagramas-entidades`, `RENDER` y `diagramView`) sobre `mlt-diagrama` (Fase 1). Dibuja las
entidades como cajas con sus campos, y las relaciones como aristas con verbo y multiplicidad en los extremos.

## Ficheros a crear

- `front/src/app/features/diagrama-entidad/componentes/diagrama-entidades/diagrama-entidades.{ts,html,spec.ts}`
- `front/src/app/features/diagrama-entidad/componentes/diagrama-entidades/aristas-entidades.ts` (+ `.spec.ts`): función **pura** que construye
  las aristas; ver abajo.

## Contrato

```ts
// mlt-diagrama-entidades (class DiagramaEntidades) — inyecta SpecService y PosicionesService
readonly diagrama = input.required<DiagramaVista>();          // de core/spec/modelo.ts (tarea 02): { nombre, items, faltan, completo, sub }
readonly entidadPulsada = output<string>();                   // nombre de la entidad pulsada (la página navega: Fase 3; el diálogo es de la Fase 4)
resaltar(nombre: string | null): void;                        // delega en mlt-diagrama.resaltar (para que la página resalte la abierta)
```

- `clave` de posiciones (protected computed): `completo ? 'diagramas-entidades' : 'diagramas-entidades/' + nombre`. `mlt-diagrama` recibe
  `[posicionesGuardadas]="posiciones.posiciones(clave())"` y `(posicionesCambiadas)="posiciones.guardar(clave(), $event)"`.
- Si `faltan.length`: `mlt-aviso` con «⚠️ No existe en la spec: a, b».
- `mlt-diagrama` con `[nodos]` = `items.map(id)`, `[aristas]`, `[longest]="true"`, `[arrows]="false"`, `[colGap]="90"`, `[rowGap]="22"`,
  `[draggable]="true"`, `ask` = `«diagrama «<nombre>»»`; `(nodoPulsado)` → `entidadPulsada`. Las etiquetas de las aristas solo se ven al resaltar
  (lo resuelve el diagrama con `--on`).
- **Plantilla `#caja`** (`let-id`): la entidad `spec.m.entidad(id)`:
  - raíz con `[attr.data-ask]="'entidad ' + nombre"`.
  - cabecera: nombre y `mlt-revision-progreso [claves]="['entidad:' + nombre]"`.
  - un elemento por campo (`@for`, `track campo.nombre`): nombre en negrita (`<i>` cursiva/`--calculado` si `campo.calculado`) con un
    `mlt-punto [tono]="'acento'" [tamano]="'pequeno'"` si `m.reglasDe(entidad, campo.nombre).length > 0` (título «Tiene una regla»), y a la derecha el
    `tipo` (mono).

### `aristas-entidades.ts` (puro)

```ts
export const multiplicidadUml = (card: string): string;   // '0..N' → '*', '1..N' → '1..*', el resto igual ('1', '0..1')
export function aristasDeEntidades(entidades: Entidad[], items: string[]): AristaDiagrama[];
```

Por cada relación de cada entidad de `items` cuyo `destino` también está en `items`: una arista por **par** (clave `[a,b].sort().join('|')`, se
deduplica); `back` = la relación inversa del destino hacia el origen, si existe. Arista: `{ from, to, label: verbo + (back ? ' / ' + back.verbo : ''),
ends: { from: back ? multiplicidadUml(back.card) : '', to: multiplicidadUml(r.card) } }`. `AristaDiagrama` es de
`shared/ui/componentes/diagrama/diagrama-layout.ts`.

## Referencia del prototipo

`A-explorador.html` (localizar por nombre): vista `diagramas-entidades` en `RENDER` (≈ líneas 846-862: caja `.ent`, aristas, `uml()`, opciones del
grafo) y `diagramView`/`diagramasDe` (≈ 465-512). `hs-core.js`: `layeredGraph` (ya portado a `mlt-diagrama`). Capturas
`A-explorador_datos-Tarjetas%20y%20retenciones.png`, `A-explorador_datos.png`.

## Criterios de aceptación

- Una caja por entidad existente, con sus campos y el punto solo en los que tienen regla.
- Aristas con el verbo `a / b` si hay inversa y multiplicidad UML en los extremos; sin duplicados.
- Arrastrar guarda con `PosicionesService`; con `{}` vuelve a la colocación automática (sin lógica propia: es el input).
- `entidadPulsada` emite el nombre; **no** navega ni abre diálogos.

## Tests esperados

(Los escribe el paso de tests; `SpecService` y `PosicionesService` falsos; `provideRouter([])`.)
- `aristas-entidades.spec.ts`: `multiplicidadUml`; par con y sin inversa; destino fuera de `items` se ignora; dedup.
- `diagrama-entidades.spec.ts`: se crea; una caja por entidad con `data-ask`; punto solo con regla; aviso de `faltan`; `nodoPulsado` → `entidadPulsada`;
  la clave de posiciones del completo y de uno declarado.

## Fuera de alcance de la tarea

El diálogo con la ficha y la navegación al pulsar (Fases 3 y 4); la lista de diagramas, el check y el botón (página); estilos.

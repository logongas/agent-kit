---
description: Patrón común - los tres estilos con tipo en Artefacto<T, E>, el chip mlt-chip-resumido, a dónde lleva cada resumido, y los cambios en las reglas y la operación.
---

# Parte 1 · Patrón común, reglas y operación

Rutas relativas a `/human-markdown/front/src/app/`.

## Los estilos con tipo

`shared/common/artefacto/artefacto.ts`:

```ts
/** Cómo se enseña un artefacto. */
export type EstiloArtefacto = 'completo' | 'resumido' | 'solo-codigo';
/** Los estilos de un tipo sin código (entidad, campo, actor, operación). */
export type EstiloSinCodigo = Exclude<EstiloArtefacto, 'solo-codigo'>;

@Directive()
export abstract class Artefacto<T, E extends EstiloArtefacto = EstiloSinCodigo> {
  readonly artefacto = input.required<T>();
  readonly estilo = input<E>('completo' as E);
  abstract readonly claveRevision: Signal<string>;
  abstract readonly idDom: Signal<string | null>;
  abstract readonly ask: Signal<string>;
}
```

- Los tipos con código (R, CU, ESC, P, S, Q y las cinco reglas) heredan de
  `Artefacto<X, EstiloArtefacto>`; los demás, de `Artefacto<X>`. Con la comprobación estricta de
  plantillas de Angular, `<mlt-entidad estilo="solo-codigo">` no compila.
- `claveRevision` de un tipo sin check (campo, pendiente) es `''`: `mlt-revision-check` ya se
  oculta si la clave no existe, pero esos tipos simplemente no lo pintan.
- `idDom` es `null` en `resumido` y `solo-codigo` (como ya hace `ArtefactoRegla`), y con `sinId`.
- **`sinId` pasa a la clase base** (`input(false, { transform: booleanAttribute })`), porque ya lo
  necesitan todos los tipos que salen en la ventana emergente encima de su propia página. Se quita
  de `ArtefactoRegla` y de `OperacionFicha`.
- `artefactos.ts` no cambia.
- Specs: `artefacto.spec.ts` y `artefactos.spec.ts` prueban `sinId` en la base y el estilo
  `solo-codigo` (sus nombres de prueba cambian de «pieza» a «artefacto», ver la
  [parte 4](diseno-004.md)).

## El chip del `resumido`: `mlt-chip-resumido`

Componente nuevo en `shared/common/artefacto/chip-resumido/` (selector `mlt-chip-resumido`). Solo
dibuja el chip; qué poner lo decide el singular.

| Input | Qué es |
|-------|--------|
| `codigo` (opcional) | `R-01`, en monoespaciada |
| `texto` | El nombre o el texto; si hay `codigo`, va detrás de « · » |
| `recortar` (boolean) | Recorta `texto` con puntos suspensivos |
| `enlace`, `parametros` | Destino (`routerLink` y `queryParams`) |
| `tono` | Por defecto `neutro` |
| `titulo` | El `title`; si no se da y hay `recortar`, el texto entero |
| `ask` | El `data-ask` |

Por dentro es un `mlt-chip` con `[enlace]`, `[parametros]`, `[tono]`, `iconoFinal="arrow_forward"`,
`[titulo]` y `[ask]`. Un solo clic navega (no hay ventana emergente). El recorte es CSS en su
`.scss`: el texto va en un `span` con `display: inline-block`, `max-width: var(--chip-resumido-texto-max-width)`
(token propio, `24ch` por defecto), `overflow: hidden`, `white-space: nowrap` y
`text-overflow: ellipsis`. El tono de cada tipo sale de `tonoDeTipo` (`features/referencia/componentes/chip-tipo/chip-tipo.ts`)
para los que tienen código, y `neutro` para entidad, campo y actor.

`shared/common` puede importar de `shared/ui`, así que no rompe «Quién usa a quién». Spec propio:
el enlace, el recorte con el `title` entero, el código delante y el `data-ask`.

## El `solo-codigo`

En cada singular con código, la rama `solo-codigo` es solo `<mlt-ref [id]="artefacto().id" />`.
`mlt-ref` no cambia: sigue abriendo `mlt-ref-popover` con un clic y navegando con un doble clic.
Donde solo hay un código (`mlt-texto-enlazado`, listas de ids como `caso.requisitos`) se sigue
usando `<mlt-ref>` directamente.

## A dónde lleva cada `resumido`

Por ruta, con las funciones de `core/spec/enlaces.ts`. Donde la página destaca el `id` de la ruta,
lo destaca también al llegar por el chip.

| Tipo | Destino | Destacado |
|------|---------|-----------|
| VAL, RN, RES, CC, RUI | `rutaDeReferencia(id)` → `/reglas/ID` | Sí |
| Requisito | `/requisitos/R-nn` | Sí |
| Caso de uso | `/casos/CU-nn` | Sí (el panel) |
| Escenario | `/casos/ESC-nn` (abre la pestaña Escenarios) | Sí |
| Pantalla | `/pantallas/P-nn` | No |
| Pendiente | `/pendiente/S-nn` o `Q-nn` | Sí |
| Actor | `rutaDeActor(nombre)` → `/actores/Nombre` | No |
| Entidad | `rutaDeEntidad(nombre)`; dentro de un diagrama, `rutaDeDiagrama('entidades', diagrama)` con `parametrosDeDetalle` | No |
| Campo | El de su entidad | No |
| Operación | Como hoy, `/entidades/<Entidad>` | No |

## Reglas (VAL, RN, RES, CC, RUI)

`features/regla/componentes/`:

- `ArtefactoRegla extends Artefacto<Regla, EstiloArtefacto>`; pierde su `sinId` (pasa a la base).
- En las cinco plantillas, la rama `resumido` de hoy (línea con check) se sustituye por:

  ```html
  <mlt-chip-resumido [codigo]="artefacto().id" [texto]="textoPlano(artefacto().texto)" recortar
    [enlace]="ruta()" [tono]="tono()" [ask]="ask()" />
  ```

  con `ruta = rutaDeReferencia(id)` y `tono = tonoDeTipo(tipo)` en `ArtefactoRegla`. El campo
  calculado pone `campo · cuando` como texto. `textoPlano` (`core/spec/referencias.ts`) quita las
  marcas de negrita y cursiva.
- Se añade la rama `solo-codigo`: `<mlt-ref [id]="artefacto().id" />`.
- El `completo` y los plurales no cambian.
- Se quita del `.scss` lo que solo servía a la línea del `resumido` (`__texto` con elipsis…).
- Specs: el `resumido` es un enlace a `/reglas/ID` sin check y con el texto recortado; el
  `solo-codigo` es un `mlt-ref`.

No hay ningún sitio de la app que use hoy el `resumido` de las reglas, así que no cambia nada a la
vista.

## Operación

`features/entidad/componentes/operacion/`:

- `OperacionFicha extends Artefacto<Operacion>` (sin `solo-codigo`); pierde su `sinId`.
- El `resumido` pasa a usar `mlt-chip-resumido` con `texto = "Entidad › Op"`, tono `neutro`, el
  mismo enlace y título. Así gana la flecha, como los demás `resumido`.
- **Actor**: `<span class="c-operacion__actor">👤 <mlt-texto-enlazado [texto]="actor">` pasa a
  `👤` seguido de un `<mlt-actor estilo="resumido">` por cada nombre de `artefacto().actores`
  (ver la [parte 3](diseno-003.md)). El 👤 se queda fuera de los chips.
- **«Puede enviar»**: cada `mlt-chip mono` pasa a `<mlt-campo estilo="resumido">` con la entidad de
  la operación y el nombre (ver «Campo» en la [parte 2](diseno-002.md)). Lo demás de la línea
  («nada», la nota) no cambia.
- Specs: el actor es un chip por actor que enlaza a `/actores/<nombre>`; los campos de «Puede
  enviar» enlazan a la entidad.

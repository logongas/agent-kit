---
description: Tarea 10 de la Fase 4 - shared/common/robot con mlt-robot, el botón 🤖 que aparece en la esquina de la pieza bajo el ratón (data-ask) y el botón fijo de la vista entera, que abren el diálogo de petición con el contexto y enseñan el aviso al enviar.
---

# 10 · `mlt-robot`

## Objetivo

Port de `installAsk()` (`hs-core.js` 1060-1128): el robot que sigue al ratón y el robot fijo. Al pulsarlos se abre el diálogo de petición (tarea 05) con «Sobre qué» ya puesto; si se envía, un aviso (snackbar) lo confirma. El robot **se pone en `main-layout`** (tarea 13).

## Ficheros a crear

- `front/src/app/shared/common/robot/robot.ts`, `robot.html`, `robot.scss` (estructural) y `robot.spec.ts`.

Importa de `./robot-objetivo` (`objetivoDeRobot`, `posicionDeRobot`, `nombreDeVista`, tarea 04), que está en la misma carpeta.

## Contrato

```ts
// robot.ts — selector mlt-robot, clase Robot, host: { 'data-sin-robot': '' }
private readonly router = inject(Router);
private readonly dialogoPeticion = inject(DialogoPeticionService);
private readonly peticion = inject(PeticionService);        // solo para leer panel() en el aviso
private readonly snackBar = inject(MatSnackBar);

protected readonly objetivo = signal<HTMLElement | null>(null);                 // la pieza bajo el ratón
protected readonly posicion = computed(() => objetivo ? posicionDeRobot(objetivo.getBoundingClientRect(), { ancho: window.innerWidth, alto: window.innerHeight }) : null);
protected abrir(elemento: HTMLElement | null): Promise<void>;
//  1) objetivo.set(null)   2) contexto = contextoDe(elemento, nombreDeVista(this.router.url))   (core/peticion: con null solo `vista «X»`)
//  3) const respuesta = await dialogoPeticion.open({ titulo: 'Pedir un cambio a Claude' }, contexto)
//  4) si respuesta: snackBar.open(`🤖 Enviado a ${peticion.panel() || '(sin panel)'}${respuesta.aviso ? ' · ' + respuesta.aviso : ''}`, undefined, { duration: 3200 })
```

Eventos (en el constructor, con `fromEvent` y `takeUntilDestroyed`; la app es zoneless, así que cada cambio va a una señal):

- `mouseover` en `document`: `const el = objetivoDeRobot(e.target)`; si el destino está dentro del propio robot (`[data-sin-robot]`) se deja el botón como está y se cancela el temporizador de ocultar; si `el` es `null` se oculta a los 250 ms (`setTimeout`, cancelado por el siguiente `mouseover`); si `el` es el mismo que ya está, no hace nada; si no, `objetivo.set(el)`.
- `scroll` en `window` con `capture: true`: oculta el botón (`objetivo.set(null)`), como el prototipo.
- Cancelar el temporizador al destruir.

Plantilla:

```html
@if (objetivo(); as o) {
  <div class="c-robot__sobre" [style.left.px]="posicion()?.left" [style.top.px]="posicion()?.top">
    <mlt-boton-flotante etiqueta="Pedir un cambio a Claude sobre esto" tamano="pequeno" (click)="abrir(o)">🤖</mlt-boton-flotante>
  </div>
}
<mlt-boton-flotante etiqueta="Pedir un cambio a Claude sobre esta vista" posicion="fija" (click)="abrir(null)">🤖</mlt-boton-flotante>
```

`robot.scss` (BEM, tokens, **solo estructural**):

```scss
.c-robot {
  --robot-sobre-z-index: 1100;                 // por encima de los diálogos de Material (z-index 1000): el robot sale también dentro de ellos
  &__sobre { position: fixed; z-index: var(--robot-sobre-z-index); }
}
```

`mlt-boton-flotante` en `fija` ya está fijo (tarea 01). El host `mlt-robot` lleva `class="c-robot"` si hace falta para el BEM. Sin `data-ask` en el robot (no es una pieza).

## Referencia del prototipo

`hs-core.js` 1060-1128 (`installAsk`: `hover`, `fab`, `mouseover`, `scroll`, `open(target)`), 1049-1058 (`sendPrompt`: el toast «🤖 Simulado: …»; aquí «Enviado a …»), y la wiki `agents_wiki/dominio/peticion-de-cambio.md`. `A-explorador.html` 146-150 (posición del `hover` y del `fab`).

## Criterios de aceptación

- Pasar el ratón sobre una pieza con `data-ask` pone el botón 🤖 en su esquina superior derecha, sin salirse de la ventana; sobre el boceto grande no sale, sobre una miniatura sí; sobre el propio botón se mantiene.
- Pulsar el botón de la pieza abre el diálogo con `contextoDe(pieza, vista)`; el botón fijo abre el diálogo con `['vista «X»']`.
- Tras enviar con éxito sale el aviso; si se cancela, no sale nada.
- El hover desaparece 250 ms después de salir de las piezas y al hacer scroll.

## Tests esperados

(Los escribe el paso de tests.) `robot.spec.ts` con falsos de `DialogoPeticionService` (`open: vi.fn().mockResolvedValue(...)`), `PeticionService`, `MatSnackBar` y `provideRouter([])`: se crea; con un DOM de prueba un `mouseover` sobre un `[data-ask]` con tamaño (stub de `getBoundingClientRect` y de `tieneTamano` si hace falta) muestra el botón;
pulsar el fijo llama a `open` con `['vista «Explorador»']`; con respuesta abre el snackbar y con `undefined` no. Fuera de jsdom: **lo comprueba el navegador**.

## Fuera de alcance de la tarea

Ponerlo en `main-layout` (tarea 13); el diálogo (05); los estilos (Fase 5).

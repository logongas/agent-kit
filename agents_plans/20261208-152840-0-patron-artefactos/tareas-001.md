---
description: Tareas de la parte 1 - la base Artefacto<T, E> con sinId, el chip mlt-chip-resumido, el resumido y el solo-codigo de las cinco reglas, el resumido de la operación y la comprobación en el navegador.
---

# Parte 1 · Patrón común, reglas y operación

Las tareas de la [parte 1 del diseño](diseno-001.md), salvo el actor y «Puede enviar» de la
operación, que van en las partes 3 y 2 (ver «Discrepancias» en [tareas.md](tareas.md)). Rutas
relativas a `/human-markdown/front/src/app/`.

Cada tarea deja el front compilando (`cd human-markdown/front && npx ng build`) y todos sus tests en
verde (`npx ng test --watch=false`). «Pieza» no se cambia en esta parte (es de la parte 4).

- [ ] **La base `Artefacto<T, E>` con `sinId`.** En `shared/common/artefacto/artefacto.ts`, como
      dice «Los estilos con tipo» de [diseno-001.md](diseno-001.md):
  - `EstiloArtefacto` pasa a `'completo' | 'resumido' | 'solo-codigo'`, y se añade
    `EstiloSinCodigo = Exclude<EstiloArtefacto, 'solo-codigo'>`.
  - La clase pasa a `Artefacto<T, E extends EstiloArtefacto = EstiloSinCodigo>`, con
    `estilo = input<E>('completo' as E)`.
  - Se añade `sinId = input(false, { transform: booleanAttribute })` a la base, y en la misma tarea
    se quita la declaración de `sinId` de `ArtefactoRegla` (`features/regla/componentes/artefacto-regla.ts`)
    y de `OperacionFicha` (`features/entidad/componentes/operacion/operacion.ts`), para que no se
    declare dos veces. `idDom` de cada subclase sigue leyendo `sinId()` igual que hoy.
  - `artefactos.ts` no cambia.
  - `artefacto.spec.ts`: tests de `sinId` (falso por defecto, vale como atributo sin valor) y de
    una subclase con `EstiloArtefacto` que acepta `solo-codigo`. Se mantienen los nombres de hoy
    (`PiezaPrueba`…).
  - Hecho cuando: compila, pasan todos los tests (también los de `operaciones`, `ref-popover`, las
    fichas y las reglas, que usan `sinId`) y `grep -rn "sinId = input" src/app` solo encuentra la
    base y `operaciones.ts`.

- [ ] **El chip `mlt-chip-resumido`.** Componente nuevo en `shared/common/artefacto/chip-resumido/`
      (`chip-resumido.ts`, `.html`, `.scss`, `.spec.ts`), clase `ChipResumido`, selector
      `mlt-chip-resumido`, como dice «El chip del `resumido`» de [diseno-001.md](diseno-001.md):
  - Inputs: `codigo` (opcional), `texto`, `recortar` (boolean con `booleanAttribute`), `enlace`,
    `parametros`, `tono` (`Tono`, por defecto `neutro`), `titulo` (si no se da y hay `recortar`, el
    texto entero) y `ask`.
  - Por dentro es un `mlt-chip` con `[enlace]`, `[parametros]`, `[tono]`,
    `iconoFinal="arrow_forward"`, `[titulo]` y `[ask]`. El código va en monoespaciada y, si lo hay,
    el texto detrás de « · ».
  - Recorte con CSS: el texto en un `span` con `display: inline-block`, `max-width`,
    `overflow: hidden`, `white-space: nowrap` y `text-overflow: ellipsis`. El ancho es el token
    **`--chip-resumido-texto-ancho-maximo`** (`24ch`), siguiendo la convención de tokens de los
    `.scss` del proyecto (token de diseño y `privateState` que activa el recorte solo con
    `recortar`).
  - No importa nada de `features/` ni de `api/` (solo `shared/ui` y, si hace falta, `core/`).
  - Spec: el chip es un enlace al destino (con sus parámetros), con la flecha; con `codigo` sale
    delante del texto; con `recortar` lleva la clase o el estado del recorte y el `title` es el
    texto entero; un `titulo` dado manda sobre el texto; pone el `data-ask`; el tono por defecto es
    `neutro`.
  - Hecho cuando: compila y pasan todos los tests.

- [ ] **Las cinco reglas: `resumido` como chip y `solo-codigo`.** En `features/regla/componentes/`,
      como dice «Reglas» de [diseno-001.md](diseno-001.md):
  - `ArtefactoRegla extends Artefacto<Regla, EstiloArtefacto>`, con `ruta = computed(() =>
    rutaDeReferencia(artefacto().id))` y `tono = computed(() => tonoDeTipo(<tipo de la regla>))`.
  - En `validacion`, `regla-negocio`, `restriccion`, `campo-calculado` y `regla-pantalla`, la rama
    `resumido` de hoy (la línea con check) se sustituye por
    `<mlt-chip-resumido [codigo]="artefacto().id" [texto]="…" recortar [enlace]="ruta()" [tono]="tono()" [ask]="ask()" />`,
    con `texto` = `textoPlano(artefacto().texto)`; en el campo calculado,
    `` `${campo} · ${textoPlano(cuando)}` ``.
  - Se añade la rama `solo-codigo`: `<mlt-ref [id]="artefacto().id" />`.
  - El `completo` y los plurales no cambian.
  - En el `.scss` de cada una se quita lo que solo servía a la línea del `resumido` (el modificador
    `--resumido` y los `privateState` de `__texto` que solo él cambiaba), sin cambiar cómo se ve el
    `completo`.
  - Specs de las cinco: el `describe('resumido')` pasa a probar que es un enlace a `/reglas/ID`, con
    el código, el texto recortado y el texto entero en el `title`, el tono del tipo, el `data-ask`,
    sin check y sin `id`; uno nuevo `describe('solo-codigo')` prueba que es solo un `mlt-ref` con el
    id. Los tests del `completo`, de `sinId` y de los plurales siguen pasando sin cambios.
  - Hecho cuando: compila, pasan todos los tests y `ref-popover`, las fichas y `/reglas` usan las
    reglas igual que antes (ninguna plantilla de la app usa su `resumido`).

- [ ] **El `resumido` de la operación con `mlt-chip-resumido`.** En
      `features/entidad/componentes/operacion/`, como dice «Operación» de
      [diseno-001.md](diseno-001.md), salvo el actor y «Puede enviar», que no se tocan:
  - `OperacionFicha` sigue siendo `Artefacto<Operacion>` (sin `solo-codigo`); su `sinId` ya viene de
    la base (primera tarea).
  - La rama `resumido` pasa de `mlt-chip` a
    `<mlt-chip-resumido [texto]="artefacto().entidad + ' › ' + artefacto().nombre" [enlace]="ruta()" [titulo]="tituloEnlace()" />`:
    tono `neutro`, el mismo enlace (`/entidades/<Entidad>`) y el mismo título, ahora con la flecha.
    Sin `data-ask`, como hoy, y sin `recortar`.
  - `operacion.spec.ts`, `describe('estilo resumido')`: se adapta a `mlt-chip-resumido` (texto
    «Entidad › Op», `href`, `title`, la flecha, sin `id` ni `data-ask`, también para una operación
    `no`). Se adaptan, si comprueban el chip, los specs de `requisito-fila`, `escenario` y
    `caso-arbol`, que lo usan.
  - Hecho cuando: compila y pasan todos los tests.

- [ ] **Comprobación en el navegador.** Con el back arrancado sobre la especificación de ejemplo
      (`/human-markdown/back/test/fixtures/banco-cuentas/spec.md`) y el front compilado, con el skill
      `playwright-cli`, hacer capturas y mirarlas:
  - El chip de una operación, con la flecha, en un caso de uso (árbol de la pestaña Flujo), en un
    escenario y en un requisito; un clic lleva a la ficha de su entidad.
  - La ficha de una entidad (sus RES, CC y operaciones con VAL y RN), la ventana emergente de un
    `mlt-ref` de regla y `/reglas/<tipo>` se ven igual que antes de esta parte.
  - Hecho cuando: todo lo anterior se ve así. Si algo no se ve como antes, la tarea falla y se dice
    qué.

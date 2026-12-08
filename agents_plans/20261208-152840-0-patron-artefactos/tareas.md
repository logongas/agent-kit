---
description: Tareas con check para aplicar por partes el diseño de artefactos - parte 1 (patrón común, chip del resumido, reglas y operación), parte 2 (los ocho tipos), parte 3 (actor obligatorio) y parte 4 (cabecera de los diálogos y «artefacto»).
sources:
  - resource: diseno.md
---

# Tareas · Todos los artefactos se enseñan igual

Las tareas con check que llevan a cabo el [diseño](diseno.md), una parte de tareas por cada parte del
diseño y en el mismo orden. Están las de las cuatro partes.

## Intención

La del [PRD](prd.md) y la del [diseño](diseno.md): que cada tipo de artefacto se enseñe siempre con
los mismos estilos (`completo`, `resumido`, `solo-codigo` y un plural), que la X de los diálogos de
ficha no tape el contenido y que haya una sola palabra, «artefacto».

Esta fase lo parte en tareas que `/do-plan-aplicar` hace una a una en un subagente. Se aplican por
partes, en el orden del diseño (`diseno-001.md` → `diseno-004.md`), y cada parte deja la app
funcionando y la wiki al día con lo que ha hecho. Las tareas de cada parte están en su
`tareas-00n.md`, enlazado abajo.

## Contexto

Comprobado en el código (rutas relativas a `/human-markdown/front/src/app/`):

- `shared/common/artefacto/artefacto.ts` tiene `EstiloArtefacto = 'completo' | 'resumido'` y
  `Artefacto<T>` con `artefacto`, `estilo` y los abstractos `claveRevision`, `idDom` y `ask`; no
  tiene `sinId`. Sus specs (`artefacto.spec.ts`, `artefactos.spec.ts`) usan una subclase
  `PiezaPrueba`/`PiezasPrueba`.
- `sinId` se declara en `features/regla/componentes/artefacto-regla.ts` (con `booleanAttribute`), en
  `features/entidad/componentes/operacion/operacion.ts` (`input(false)`, **sin** `booleanAttribute`)
  y en `features/entidad/componentes/operaciones/operaciones.ts`. Lo usan `operaciones.html`
  (`[sinId]="sinId()"`), `ref-popover.html` (las cinco reglas con `[sinId]="true"`),
  `ficha-entidad.html` y `ficha-pantalla.html`.
- **Reglas**: las cinco plantillas (`validacion`, `regla-negocio`, `restriccion`, `campo-calculado`,
  `regla-pantalla`) tienen la misma rama `resumido`: un `div.c-X.c-X--resumido` con
  `mlt-revision-check`, `mlt-ref` y `div.c-X__texto` con `mlt-texto-enlazado`. El campo calculado
  pinta `<b>campo</b> · cuando`. El `.scss` de cada una tiene, para esa línea, el modificador
  `&--resumido` y los `privateState` de `__texto` (`white-space`, `overflow`). **Ninguna plantilla de
  la app usa el `resumido` de las reglas**: solo sus specs (`describe('resumido')`).
- **Operación**: el `resumido` es `<mlt-chip [enlace]="ruta()" [titulo]="tituloEnlace()">Entidad ›
  Op</mlt-chip>`, sin `iconoFinal` ni `data-ask`. Lo usan `requisito-fila.html`, `escenario.html` y
  `caso-arbol.html` (`<mlt-operacion [artefacto]="…" estilo="resumido" />`). Lo prueba el
  `describe('estilo resumido')` de `operacion.spec.ts`.
- **`mlt-chip`** (`shared/ui/componentes/chip/`): inputs `tono`, `mono`, `forma`, `tamano`,
  `invertido`, `contorno`, `tachado`, `iconoFinal`, `titulo`, `enlace`, `parametros`, `pulsable` y
  `ask`. Con `enlace` pinta un `<a routerLink queryParams title data-ask>`; `iconoFinal` va como
  `mat-icon` detrás del contenido.
- Funciones de apoyo: `tonoDeTipo(tipo): Tono` (`features/referencia/componentes/chip-tipo/chip-tipo.ts`),
  `rutaDeReferencia(id): string[] | null` y `rutaDeEntidad(nombre)` (`core/spec/enlaces.ts`),
  `textoPlano(texto)` (`core/spec/referencias.ts`).
- **Tokens CSS de componente**: en español, `--<componente>-<nombre>` para el token de diseño y
  `--<componente>-privateState-<nombre>` para el estado interno (por ejemplo
  `--pagina-ancho-maximo` en `shared/ui/layout/pagina/pagina.scss`, o `validacion.scss`).
- **Compilar y probar** (en `/human-markdown/front`): `npx ng build` y `npx ng test --watch=false`
  (Vitest con jsdom). No hay lint.

## Cuerpo

1. [Parte 1 · Patrón común, reglas y operación](tareas-001.md): la base `Artefacto<T, E>` con
   `sinId`, el chip `mlt-chip-resumido`, el `resumido` y el `solo-codigo` de las cinco reglas, el
   `resumido` de la operación y la comprobación en el navegador.
2. [Parte 2 · Los ocho tipos](tareas-002.md): entidad, campo (con «Puede enviar» de la operación),
   caso de uso, escenario, requisito, pendiente, pantalla y actor como artefactos, el «Dónde» de las
   reglas, las vistas Requisitos y Pendiente en tablas y la comprobación en el navegador.
3. [Parte 3 · Toda operación tiene un actor que existe](tareas-003.md): `resolverActores`, el
   actor `System` en la fixture, la regla en `build`, `actores` en `spec.json`, el formato del
   skill, el modelo del front, los chips del actor (operación, caso de uso y `mlt-casos-uso`) y la
   comprobación final.
4. [Parte 4 · La cabecera de los diálogos y «artefacto»](tareas-004.md): la cabecera fija con la X
   en los diálogos de ficha, «pieza» → «artefacto» en el front, el back, el skill y el README, y la
   comprobación final.

## Decisiones

Además de las del [PRD](prd.md) y del [diseño](diseno.md), que se respetan todas:

- **Un esqueleto y una parte por cada parte del diseño** (`tareas.md` y `tareas-001.md`…), para
  añadir las siguientes sin tocar las ya aplicadas.
- **El actor y «Puede enviar» de la operación no van en la parte 1**: necesitan cosas que crean
  las partes 2 y 3 (ver «Discrepancias»).
- **El token de recorte del chip se llama `--chip-resumido-texto-ancho-maximo`**, siguiendo la
  convención de tokens en español del código.
- **El `resumido` de la operación sigue sin `data-ask`**, como hoy.
- **«Pieza» se cambia en la parte 4**, también en los specs de la base que toca la parte 1: la
  parte 4 tiene la lista completa y su `grep` de comprobación.
- **Cada tarea deja el front compilando (`npx ng build`) y todos sus tests en verde
  (`npx ng test --watch=false`)**, además de lo que diga la propia tarea.
- **Cada parte termina con una comprobación en el navegador** (skill `playwright-cli`, con capturas).
- **La wiki se actualiza al aplicar cada parte con lo que esa parte deja hecho**, y ADR-14 se
  reescribe ya en la parte 1, porque su decisión (tres estilos y chip común) se aplica en ella.
- **Los chips del actor del caso de uso** (el «· Actor:» del `completo` y la columna «Actor» de
  `mlt-casos-uso`) **van en la parte 3**, como el de la operación: salen de `actores`, que crea la
  parte 3. En la parte 2 el actor se pinta como texto.
- **La clase del escenario pasa a `EscenarioArtefacto`**, como los otros tipos nuevos.
- **Las tareas de la parte 2 van por tipo, en el orden de sus dependencias**: entidad, campo, caso
  de uso, escenario, requisito, pendiente, pantalla, el «Dónde» de las reglas y actor.
- **La documentación de la parte 2 es solo `front/arquitectura.md`.**
- **En la parte 3 cada lado pasa lo suyo**: las tareas del back, `npm run lint`, `npm test`,
  `npm run build` y `npm run test:e2e`; las del front, `npx ng build` y `npx ng test --watch=false`;
  la comprobación final, los dos.
- **El front da `actores` por presente**, como dice el schema, sin `?? []`.
- **No se hace nada por un `spec.json` antiguo sin `actores`**: ni código ni aviso. `start` lo
  sirve sin validar y el front puede fallar hasta que se pase `build`.
- **Las tareas de la parte 3 van en este orden**: `resolverActores`, la fixture (antes que la regla,
  para que la prueba de oro no falle), la regla, `actores` en `spec.json`, el skill, y después el
  front (modelo y chips), que lee lo que escribe el back.
- **La documentación de la parte 3 es solo lo de esa parte**, sin cambiar «pieza».
- **Todo lo de la wiki de la parte 4 va en «Documentación»** («pieza», `front/dialogo/TEMA.md`),
  con el `grep` sobre `/agents_wiki/` al acabar; la tarea con check pasa el `grep` solo sobre el
  código, el skill y el README.
- **La parte 4 tiene cinco tareas**: la cabecera de los diálogos en una sola (quitar los tokens de
  `mlt-dialogo` sin cambiar los diálogos rompe el build), «pieza» en tres (lo que ve la persona, el
  resto del front, y el back, el skill y el README) y la comprobación final.

## Documentación

Al aplicar la **parte 1**, en `/agents_wiki/human-markdown/front/`:

- `arquitectura.md`, sección «Artefactos»:
  - los tres estilos (`completo`, `resumido`, `solo-codigo`) y que `solo-codigo` solo lo tienen los
    tipos con código;
  - `Artefacto<T, E>` (`E`, los estilos que admite el tipo; `EstiloSinCodigo` por defecto) y
    `sinId` en la clase base (fuera de la lista de lo que declara cada subclase);
  - `mlt-chip-resumido` en `shared/common/artefacto/chip-resumido/`: qué recibe, que solo dibuja el
    chip con la flecha, y su token `--chip-resumido-texto-ancho-maximo`;
  - el `solo-codigo` de las reglas es `mlt-ref`, que sigue siendo también lo de los textos y las
    listas de códigos;
  - el `resumido` de las reglas es el chip «código · texto» recortado que lleva a `/reglas/ID`, y el
    de la operación, el chip «Entidad › Operación» con flecha;
  - la `description` de la página, si hace falta.
  La tabla de tipos y «Pendientes de seguir el patrón» no cambian todavía (lo hace la parte 2).
- `ADR.md`: reescribir ADR-14 con el texto de «ADR-14 de `front/ADR.md` (reescrito)» del
  [diseño](diseno.md).

Al aplicar la **parte 2**, en `/agents_wiki/human-markdown/front/arquitectura.md`:

- sección «Artefactos»: la tabla de los catorce tipos con su singular y su plural (desaparece
  «Pendientes de seguir el patrón»); qué usa cada sitio al mencionar un artefacto (`solo-codigo`,
  `resumido` o texto); qué enseña la ventana emergente de cada tipo; que los plurales que son tabla
  compactan sus celdas con `--tabla-celda-padding` dentro de una ficha;
- sección `core/`: `Campo.entidad` y `campoMencionado` de `core/spec/modelo.ts`;
- la `description` de la página, si hace falta.

El actor como chips se documenta con la parte 3.

Al aplicar la **parte 3**, en `/agents_wiki/human-markdown/`, sin cambiar «pieza» (es de la
parte 4):

- `back/conversion.md`, «Semántica»: el actor de una operación permitida se comprueba
  (obligatorio y que exista, con la regla de los casos de uso); quitar «el `actor` de una acción es
  texto libre»; la conversión escribe `actores` en operaciones y casos de uso con
  `conversion/actores.ts`.
- `back/ADR.md`: ADR-06 nuevo con el texto de «ADR-06 de `back/ADR.md` (nuevo)» del
  [diseño](diseno.md), y la `description`.
- `dominio/glosario.md`, «Actor»: también puede ser la propia aplicación (lo que hace sola).
- `dominio/especificacion.md`, «Operación»: su actor es obligatorio si se permite y tiene que
  existir.
- `front/arquitectura.md`: los chips del actor (operación, caso de uso, `mlt-casos-uso`) salen de
  `actores`; `core/spec/` lee `actores` (no lo calcula), la ficha del actor lo usa para sus casos y
  operaciones, y la huella no lo cuenta.

Al aplicar la **parte 4**, en `/agents_wiki/`, lo que queda de la lista de «Documentación» del
[diseño](diseno.md):

- «Pieza» → «artefacto» (con su género) en `human-markdown/dominio/` (`glosario.md`,
  `especificacion.md` con «## Piezas» → «## Artefactos», `flujo-de-trabajo.md`,
  `peticion-de-cambio.md`, `revisado.md`), `human-markdown/comun/api.md`,
  `human-markdown/back/` (`glosario.md`, `conversion.md`, `ADR.md`), `human-markdown/front/`
  (`glosario.md`, `arquitectura.md`, `ADR.md`, `dialogo/TEMA.md`) y `/agents_wiki/index.md`. Se deja
  donde significa otra cosa: «dos piezas» de un diálogo (`front/glosario.md`, «Diálogo»), «pieza
  propia de esta app» y «las piezas de las otras carpetas» de `front/arquitectura.md`, y «las piezas
  que comparten» de `back/conversion.md`.
- `dominio/glosario.md`: «Pieza» pasa a «Artefacto», con la misma definición («cualquier cosa de la
  especificación que se puede señalar, revisar o pedir que cambie (entidad, regla, pantalla,
  paso…)»), en su orden alfabético; «Huella», «Petición de cambio» y «Revisado» dicen «artefacto».
  Es la única definición: `front/glosario.md`, «Artefacto», pasa a ser un enlace a ella.
- `front/dialogo/TEMA.md`: `sinCabecera` de `mlt-dialogo` y cómo pone una ficha la X en su
  cabecera; `templates/dialogo.scss` y `templates/_dialog.scss` al día con el código (hoy no
  coinciden).
- `front/arquitectura.md`, «Las tablas de reglas piden ancho»: el reparto de cabecera y cuerpo de
  las fichas en el diálogo (`--ficha-*-cuerpo-overflow`, la cabecera no se desplaza).
- Al acabar, `grep -rn -w -i -E "piezas?" /agents_wiki/` solo encuentra los sentidos que se dejan.

## Dudas pendientes

Nada.

### Discrepancias con los planes anteriores

Con [`diseno-001.md`](diseno-001.md), sección «Operación»:

- **El actor de la operación** (`👤` y un `<mlt-actor estilo="resumido">` por cada nombre de
  `artefacto().actores`) no se hace en la parte 1, porque `mlt-actor` es de la parte 2 y `actores`
  de la parte 3. Va en la tarea «Los chips del actor» de la **parte 3** (la 2 se aplica antes y aún
  no tiene `actores`). Hasta entonces el actor se pinta como hoy.
- **«Puede enviar»** con `<mlt-campo estilo="resumido">` no se hace en la parte 1, porque
  `mlt-campo` es de la parte 2. Va en la tarea «Campo» de la **parte 2**. Hasta entonces se pinta
  como hoy.
- Los specs del actor y de «Puede enviar» de la operación se cambian con ellos, en esas partes.

Con [`diseno-001.md`](diseno-001.md), sección «El chip del `resumido`»:

- El token es `--chip-resumido-texto-ancho-maximo`, no `--chip-resumido-texto-max-width`.

Con [`diseno-002.md`](diseno-002.md), secciones «Caso de uso» y «Actor»:

- **El actor del caso de uso `completo`** («· Actor:» seguido de un `<mlt-actor estilo="resumido">`
  por cada nombre de `artefacto().actores`) y **la columna «Actor» de `mlt-casos-uso`** (chips
  `resumido` de `actores`) no se hacen en la parte 2, porque `actores` es de la parte 3. Van en la
  tarea «Los chips del actor» de la **parte 3**. En la parte 2 el actor se pinta como texto
  (`actor`).

## Descartado

Además de lo descartado en el [PRD](prd.md) y en el [diseño](diseno.md):

- **Un solo `tareas.md` con una sección por parte**: crecería mucho y habría que editarlo en cada
  ejecución.
- **Planes separados por parte** (`tareas-parte1.md`…): rompe la convención de partes y el diseño
  habla de un solo `tareas.md`.
- **Crear ya versiones mínimas de `mlt-actor`, `mlt-campo` y `actores` en la parte 1**: adelanta a
  medias el trabajo de otras partes.
- **Dejar el actor y «Puede enviar» en la parte 1 como tareas que se aplican después de las partes 2
  y 3**: `/do-plan-aplicar` va en el orden de los ficheros.
- **`--chip-resumido-texto-max-width`**: no sigue la convención de tokens del código.
- **Poner `data-ask` al `resumido` de la operación**: hoy no lo tiene y el PRD pide que todo se vea
  como hoy salvo lo que dice que cambia.
- **Renombrar «pieza» en los specs de la base en la parte 1.**
- **Pasar solo los specs de lo tocado en cada tarea**: el build y todos los tests en cada tarea.
- **Sin comprobación en el navegador en la parte 1.**
- **Reescribir ADR-14 al final, o no tocar la wiki hasta la última parte.**
- **Crear `mlt-casos-uso` sin la columna «Actor» hasta la parte 3**: la columna se crea ya, con el
  texto.
- **Pintar en la parte 2 los chips del actor comparando el nombre exacto**: se escribiría dos veces,
  la primera con la regla que el diseño descarta.
- **Dejar `EscenarioFicha`**: los otros tipos nuevos se llaman `XArtefacto`.
- **Poner las menciones («Dónde», «Datos»…) dentro de la tarea de cada tipo nombrado, o partir las
  tareas grandes en singular, plural y vista**: tareas más desiguales o muchas más.
- **Adelantar en la parte 2 las páginas de dominio de la wiki**: lo que les toca es de las partes 3
  y 4.
- **Pasar los dos lados en cada tarea de la parte 3, o el back sin lint**: cada tarea comprueba lo
  que toca.
- **`actores ?? []` en el front**: el front confía en el schema.
- **Avisar por escrito (wiki, tareas) de que hay que regenerar un `spec.json` antiguo, o que
  `start` valide el `spec.json` y avise**: no se hace nada por él.
- **Juntar en una tarea la regla y `actores` en `spec.json`**: sale una tarea muy grande.
- **Hacer el front antes que el back**: el front lee lo que escribe el back.
- **Cambiar ya «pieza» en las páginas que toca la parte 3.**
- **Una tarea con check para la wiki de la parte 4**: la wiki la cambia `/do-plan-aplicar` al
  final, con un solo subagente.
- **Juntar en una tarea las tres de «pieza»**: tocaría el front, el back y el skill a la vez.
- **Partir la tarea de los diálogos**: entre las dos el build quedaría roto.

## Fuera de alcance

El del [PRD](prd.md) y el del [diseño](diseno.md), y además:

- Los planes de `agents_plans/`: no se tocan aunque digan «pieza».

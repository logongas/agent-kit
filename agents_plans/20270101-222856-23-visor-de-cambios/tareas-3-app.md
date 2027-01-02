---
description: Tareas de la app de human-code (Angular y Angular Material, human-code/lib/app), la página con el menú de vistas, el mapa, los filtros, la barra de estado y el diálogo de código con su diff, que acaba en un HTML suelto. En cinco fases.
sources:
  - resource: diseno/3-app.md
  - resource: diseno.md
---

# Tareas 3 · La app

Construir `human-code/lib/app/`: la página que enseña un `grafo.json` con el visualizador ya hecho, y su compilación en `human-code/lib/plantilla.html`. Va después de la 1 (el JSON) y la 2 (el visualizador), que están acabadas, y antes de la [4 (el escáner)](tareas-4-escaner.md).

## Intención

La de [diseno.md](diseno.md#intención) y la del [anexo 3](diseno/3-app.md#intención): quien revisa una rama elige a la izquierda **qué vista** mira, a la derecha **qué filtra**, y llega hasta la palabra que ha cambiado. El menú lo escribe la IA para cada rama; los filtros son siempre los mismos.

Hoy hay un JSON de ejemplo y un mapa que funciona en una página de prueba, pero ninguna app: la primera se borró a medias. Al acabar este plan, el ejemplo se abre con doble clic, sin red ni servidor, y hace todo lo del anexo 3.

Es una versión inicial, y la persona pedirá cambios al usarla: se prefiere que funcione entera y sea fácil de retocar a que sea perfecta.

## Contexto

- **Qué hace la app**: el [anexo 3](diseno/3-app.md), que es el contrato. Lo que este plan cambia de él está en [Discrepancias](#discrepancias-con-los-planes-anteriores), y ahí manda el plan.
- **Cómo se ve**: [app-pantalla.png](diseno/referencias/app-pantalla.png) y [app-codigo.png](diseno/referencias/app-codigo.png), salvo lo que dicen el anexo y este plan. El diff, [11-diff-fichero-cambiado.png](diseno/referencias/capturas-prototipo/11-diff-fichero-cambiado.png).
- **Lo que dice el [registro](notas/registro.md) de «App, fase 1» a «App, fase 3»** es de la app borrada: ya no obliga a nada.

### Lo que ya está hecho y se usa

| Qué | Dónde |
|---|---|
| Tipos del JSON, `FORMATO` y `crearArbol` | `human-code/lib/grafo/index.ts` |
| `crearVisualizador`, `alturaDe`, `BORDE`, `detalle`, `enlacesDe`, y los tipos `EstadoMapa`, `Aviso` y `Grupo` | `human-code/lib/visualizador/index.ts`. Cómo se usa: `/agents_wiki/human-code/visualizador.md`, sobre todo «Lo que tiene que saber quien lo usa» |
| Un ejemplo de app mínima y de vista a `EstadoMapa` | `visualizador/tests/prueba-pagina.ts` y `visualizador/casos.ts`. Son para mirar: `index.ts` no los exporta y la app no los importa |
| Los datos en la plantilla | `human-code/lib/escaner/construir.py`. **No se cambia** |
| La compilación vieja, con esbuild | `human-code/lib/compilar.mjs`. Se adapta. Cómo funcionaba: `/agents_wiki/human-code/plantilla.md` |
| El ejemplo | `human-code/example/`. **No se toca** |
| El apoyo de los tests de navegador | `visualizador/tests/navegador/apoyo.ts` y `punto-libre.ts` |

### Los dos modelos

- **El aspecto**, de human-markdown, `human-markdown/lib/front/src`. Es la mejor fuente: está en este repositorio y usa las mismas versiones. Gama índigo (`#4F39F6` es el color principal) y pizarra, letra de 10 a 32 px, radios y sombras en `styles/s01_utilities/_variables.scss`; los retoques de Material, en `styles/s02_vendor/material/`. Modelos: `shared/common/main-layout`, `cabecera` y `menu-lateral`; `shared/ui/componentes/dialogo`, `tarjeta` y `pestanas`. Su `check` no vale: es el de «revisado», sin etiqueta. Radios, árbol con checks y barra de estado no los tiene. Su wiki está algo desfasada: manda el código.
- **La arquitectura**, del banco: `/home/logongas/.cache/human-code-foto`, **solo lectura**. En `agents_wiki/comun/front/arquitectura.md`, las carpetas y quién importa a quién; en `agents_wiki/comun/front/estilos/`, BEM y tokens; en `banco/front/src/app/shared/ui/dialogos/confirmacion/`, un diálogo con su servicio.

### Comprobado al escribir este plan

En una carpeta temporal ya borrada:

- **Shiki 4.8.3** con su motor de JavaScript, los seis lenguajes del ejemplo y un tema ocupa 0,95 MB en un solo fichero, sin `import()`, si se usan `createHighlighterCoreSync` de `shiki/core`, `createJavaScriptRegexEngine` de `@shikijs/engine-javascript` y los `@shikijs/langs/<lenguaje>` uno a uno. Colorea los 299 ficheros sin errores; el mayor, `V4__territorio.sql` (764 KB y 8.381 líneas), en 0,17 segundos. No se ha probado a pintar sus 8.381 líneas en la página.
- **Roboto**: `@fontsource-variable/roboto`, `roboto-latin-wght-normal.woff2`, son 47 KB con todos los pesos.
- **La fuente de iconos** Material Symbols pesa 4 MB. Los mismos dibujos, en SVG sueltos, están en `@material-symbols/svg-400/outlined/`.
- **`fundir`** con el ejemplo da 138 piezas, 43 carpetas y 351 relaciones, como dice el anexo, **si las relaciones `implementa` se quitan en lugar de heredarse**. Si no, salen 353: dos falsas entre `ComprobadorUsuario` y `TrabajadorModule`, que implementa la misma clase.

Del anexo 3, comprobado entonces y sin repetir: la app de Angular cabe en un HTML con `file://` y una política que no deja usar la red, `ng build` da siempre los mismos bytes, y para importar los `.ts` de `grafo/` y `visualizador/` hacen falta `rewriteRelativeImportExtensions` y la biblioteca `es2023`.

### Números del ejemplo

Para los tests, con los filtros como están al abrir:

| | Sin «Implementaciones» | Con «Implementaciones» |
|---|---|---|
| Piezas y carpetas | 138 y 43 | 156 y 46 |
| `nuevo` / `cambiado` / `receta` / `igual` | 23 / 20 / 37 / 58 | 25 / 20 / 47 / 64 |
| Ficheros que se ven en «Todo el código» | 80 de 138 | 92 de 156 |
| Altura total en «Todo el código» | 12.094 líneas | 12.094 líneas |
| Ficheros que se ven en «Listado por páginas» | 10 | 11 |

Las `borrado` son cero: esos casos se prueban con un grafo pequeño.

## Reglas de todas las tareas

- **Dónde**: el código, en `human-code/lib/app/`, con las carpetas de [La arquitectura](diseno/3-app.md#la-arquitectura). Fuera de ahí solo se tocan `compilar.mjs`, `plantilla.html` (la escribe `just build`), `tsconfig.json`, los scripts del kit y la wiki. **Ni `grafo/`, ni `visualizador/`, ni el JSON, ni el escáner, ni `example/`.** Si algo no se puede hacer sin cambiarlos, la tarea falla y lo dice.
- **Quién importa a quién**: `features` → `shared` y `core`; `shared/common` → `shared/ui` y `core`; `shared/ui` → solo `shared/ui`. Los tipos de `grafo/` los puede usar cualquiera menos `shared/ui`. **Solo `visor/` importa `visualizador/`.**
- **Angular**: componentes sin sufijo, con prefijo `hc`, `OnPush`, sin zone.js, con `input()`, `output()`, `computed` y `linkedSignal`. Plantilla y estilos, en ficheros aparte. Nada de `loadComponent` ni `import()`. Se carga el skill `angular-developer` y, para Material, `angular-material-developer`.
- **Estilos**: SCSS con BEM (`c-`, `l-`, `g--`) y tokens `--hc-sys-*`, sin valores a mano. Material se retoca solo con sus `*-overrides`. En las plantillas de `features/`, de Material solo `mat-icon`.
- **Lo que decide** (qué se ve, qué se cuenta, qué se funde, el diff) son funciones puras en su propio fichero, sin Angular, con su test.
- **Versiones exactas** en `package.json`, sin `^`, con `pnpm-lock.yaml`: la plantilla tiene que salir siempre igual.
- **Accesible**: todo lo que se pulsa es un botón, un enlace o un control de Material, se llega con el teclado y tiene nombre. El color nunca es la única señal.
- **Textos, comentarios y nombres, en español.** El código no nombra ningún proyecto ni cita este plan. Los tests sí pueden usar los `id` del ejemplo.
- **Tests**: los de Vitest, `.spec.ts` junto a cada fichero. Los de navegador, en `app/tests/navegador/*.test.ts`, con `node:test` y el `playwright` de `human-code/lib`, sobre el HTML que da `construir.py` en una carpeta temporal. Sueltos, desde `human-code/lib`: `node --test 'app/tests/navegador/*.test.ts'`, **mirando que no sean 0**: con un patrón mal escrito, acaba bien sin probar nada.
- **Git**: ninguna orden que escriba. El proyecto de prueba no se toca.

## Fases

1. [La página](tareas-3-app-001.md): el proyecto de Angular, la compilación a `plantilla.html` y el marco de la pantalla. El ejemplo se abre con `file://` y dice qué se compara.
2. [El mapa y las vistas](tareas-3-app-002.md): el visor, el menú y lo que hace cada clic.
3. [Los filtros y la barra de estado](tareas-3-app-003.md): los seis paneles, las carpetas ocultas y «Ver todo».
4. [Interfaces e implementaciones](tareas-3-app-004.md): una interfaz y sus clases salen como un solo edificio, o por separado con el check.
5. [El código y el diff](tareas-3-app-005.md): el diálogo con pestañas, Shiki y el diff línea sobre línea, y el repaso final de la app entera.

Cada fase deja el kit compilando y con sus tests pasando. Ninguna deja nada roto a propósito.

## Decisiones

Valen las 13 del [anexo 3](diseno/3-app.md#decisiones) y las de [diseno.md](diseno.md#decisiones). Al escribir este plan, la persona ha decidido:

1. **Cinco fases**, para poder ir viendo la página y corregir antes de la siguiente.
2. **Iconos en SVG sueltos**, registrados en `MatIconRegistry`. Motivo: la fuente entera más que duplicaría lo que pesa cada HTML.
3. **El código, con el tema night-owl**, el del prototipo, y no con los colores de `app-codigo.png`.
4. **Un botón «Ver todo» en la barra de estado**, que vuelve a encuadrar el mapa entero. Motivo: sin él, quien mueve la cámara no tiene cómo volver.
5. **Un edificio fundido lleva el rótulo de su interfaz** en esa vista o, si no tiene, su nombre. El de la implementación («MunicipioServiceImpl + total») se pierde.
6. **Salen las letras de las zonas** en los rótulos (A, B, C), como en la imagen, aunque aún no haya capturas.
7. **Las carpetas ocultas se recuerdan en una sola lista para todas las páginas** del navegador. Motivo: ocultar `back/shared/util` tiene que valer también en la siguiente rama.
8. **En una ventana estrecha no cambia nada**: está pensada para 1280 px o más. El mapa se encoge, y por debajo de 1000 px hay desplazamiento horizontal.
9. **Un fichero «se ve» si no lo quitan ni la vista ni un filtro, aunque su carpeta esté cerrada.** Abrir carpetas no cambia los números de ficheros ni de líneas.
10. **Pulsar el fondo del mapa quita la selección y también el paso marcado.**
11. **En «Ocultar carpetas», lo que está dentro de una carpeta marcada sale marcado y apagado.** En la barra cuentan solo las que se han marcado.

Se le han enseñado y no las ha cambiado:

12. «Ver todo» deshace también el acercamiento de (◎).
13. En las vistas de pantalla, la página lleva el signo `▣`, como prevé el visualizador.
14. night-owl va como en el prototipo: comentarios más claros (`#8ea4b3` en lugar de `#637777`) y el fondo oscuro de la app.
15. El total de la barra cuenta solo las piezas que existen en la versión que se mira.
16. Los tests de navegador de la app van en `app/tests/navegador/`, con el mismo Playwright que los del visualizador.

**Candidatas a ADR** (`agents_wiki/human-code/ADR.md`): las 1, 3 y 6 del anexo 3 y la 17 de `diseno.md`. Las de este plan no lo son.

## Documentación

Con el skill `k-wiki`. La wiki no cita los planes, y las cifras son las que dé el código.

| Fase | Qué se actualiza |
|---|---|
| 1 | `human-code/plantilla.md`: deja de decir que no hay página; cómo compila ahora `compilar.mjs`, los huecos, la letra, los iconos, la política de seguridad y los errores al arrancar. Página nueva `human-code/app.md`: qué es, sus carpetas, quién importa a quién y cómo se prueba. `ADR.md`: el 09, y en el 08, que la plantilla vuelve a estar. `index.md`: la página nueva, el resumen de human-code y las filas de `setup`, `build` y `test-offline-fast`. `/AGENTS.md`: nada, salvo que su línea quede mal |
| 2 | `app.md`: dónde vive el estado, el visor, de una vista a un `EstadoMapa` y qué hace cada clic. `ADR.md`: el 10. `index.md`: la fila de `test-offline-slow` |
| 3 | `app.md`: los filtros, qué cuenta la barra y qué se recuerda en el navegador |
| 4 | `app.md`: `fundir`, con sus reglas. `glosario.md`: «fundir». `ADR.md`: el 11 |
| 5 | `app.md`: el diálogo, el coloreado y sus límites, y cómo se calcula el diff; «si quieres cambiar esto, toca aquello»; lo que no está probado. `ADR.md`: el 12. `grafo.md` y `visualizador.md`, donde digan que la app está por hacer |

Siempre, `agents_wiki/index.md` si se crea una página o cambia una `description`. Los ADR, con el número que toque si el último ya no es el 08:

```markdown
## ADR-09 · La app va en Angular y acaba en un HTML suelto

**Contexto:** quien revisa una rama quiere abrir un fichero sin arrancar nada. Y la app tiene que poder cambiarla quien ya conoce human-markdown.
**Decisión:** Angular y Angular Material, con el aspecto de human-markdown. `compilar.mjs` mete lo que deja `ng build` en una sola página, con la letra y los iconos dentro. Tiene sus propias dependencias, porque Angular pide otra versión de TypeScript que `grafo/` y `visualizador/`.
**Alternativas descartadas:**
- *TypeScript sin framework*: así era la primera app, y hay que hacer a mano los diálogos, los controles y el estado.
- *Servirla con un servidor*: hay que arrancar algo para mirar una rama.
- *La fuente de iconos entera*: 4 MB más en cada HTML.

**Consecuencias:** nada de carga diferida, porque todo tiene que salir en un solo JavaScript. Un icono nuevo se añade a la lista de SVG.

## ADR-10 · El menú lo define la IA en el JSON, y los filtros son fijos

**Contexto:** lo que hay que mirar de una rama depende de la rama.
**Decisión:** el menú son las `vistas` del JSON, en su orden. Solo es fija «Todo el código». Los filtros son siempre los mismos, valen para cualquier vista, están siempre visibles y ganan a la vista.
**Alternativas descartadas:**
- *Un menú igual para todas las ramas, o con grupos fijos*: enseña lo que no importa.
- *Filtrar pulsando la leyenda*: no se sabe que se puede.

**Consecuencias:** ningún código de la app conoce una vista concreta. Un filtro puede quitar el destino de un paso, y entonces ese paso no sale.

## ADR-11 · Una interfaz y sus implementaciones son un solo edificio

**Contexto:** en Java, casi cada clase de una capa tiene su interfaz, y quien revisa las mira como una sola cosa.
**Decisión:** por defecto, la interfaz sale con las líneas, el estado y las relaciones de todas. Lo hace la app con `fundir`, que da al visualizador otro grafo; un check las separa.
**Alternativas descartadas:**
- *Saltarse las implementaciones con flechas a trazos*: parecen relaciones indirectas, y se pierden las de los modelos y los DTO.
- *Que lo haga el visualizador*: tendría que saber qué es una interfaz.

**Consecuencias:** el visualizador ordena cada grafo por su cuenta, así que al cambiar el check algunas cosas cambian de sitio. El código se lee siempre del grafo original.

## ADR-12 · El diff va línea sobre línea, con solo la palabra distinta encendida

**Contexto:** quien revisa no retiene lo que acaba de leer, así que lo de antes y lo de ahora tienen que verse a la vez.
**Decisión:** la línea de antes va pegada encima de la de ahora y partida igual que ella. Lo igual, apagado; se encienden solo las palabras distintas, enteras.
**Alternativas descartadas:**
- *Dos columnas o un diff animado*: obligan a ir y volver con la vista, o a recordar.
- *Marcar letras sueltas*: no se lee qué ha cambiado.

**Consecuencias:** hace falta un emparejado propio, que ninguna biblioteca da. Un tramo demasiado grande sale como borrado y nuevo, y se dice.
```

## Dudas pendientes

- **De qué estado es un edificio fundido si una de sus implementaciones es `borrado`.** El anexo ordena `nuevo`, `cambiado`, `receta` e `igual`, y no dice nada de ese. El ejemplo no tiene ninguno. Mientras no se decida: si todas son `borrado`, `borrado`; si solo alguna, no cuenta, salvo que las demás sean `igual`, y entonces sale `cambiado`, porque al edificio le falta algo.

## Discrepancias con los planes anteriores

Con el [anexo 3](diseno/3-app.md), que no se toca:

- «Ver todo», en la barra de estado, no está en el anexo ni en la imagen.
- Los colores del código no son los de `app-codigo.png`, sino los de night-owl.
- El visor pone también las `marcas`, que el anexo no nombra. Para eso `fundir` cambia, además de las vistas, el `nodo` de las zonas y la `raiz` de las pantallas.
- El anexo dice «quita la selección» al pulsar el fondo: quita también el paso.

Con [tareas-4-escaner.md](tareas-4-escaner.md), ninguna: `plantilla.html` conserva su hueco `/*DATOS*/` y su `<meta name="human-code" content="formato=1">`, y `construir.py` no cambia. Su orden suelta la usan aquí los tests de navegador, y ese plan ya dice que los pasa a `human-code.sh`.

## Descartado

Además de lo del [anexo 3](diseno/3-app.md#descartado):

- **La fuente de iconos entera o recortada**: una pesa 4 MB y la otra pide otra herramienta cada vez que se añade un icono.
- **Un tema de Shiki propio, con los colores de la imagen**, y **github-dark**: la persona prefiere el del prototipo.
- **El botón de encuadrar encima del mapa**: la persona lo quiere en la barra de estado.
- **Recordar las carpetas ocultas por rama**: habría que ocultarlas otra vez en cada una.
- **Contar en la barra solo los edificios dibujados**: al abrir la página diría casi cero.
- **Esconder el menú en una ventana estrecha.**

## Fuera de alcance

- Lo de [Más adelante](diseno/3-app.md#más-adelante) del anexo 3: submenús en el JSON, las otras tres medidas de altura y las vistas con filtros ya marcados.
- Lo de [Fuera de alcance](diseno/3-app.md#fuera-de-alcance) del anexo 3: capturas, buscador, tirar del hilo, «Comparar con…», comparar con el hermano, «Qué mirar», las notas y la lista de ficheros fuera del mapa.
- El escáner, `human-code.sh`, la instalación y el README, que son del plan 4.
- Firefox, Safari, pantallas táctiles y lectores de pantalla: solo se prueba con Chromium.

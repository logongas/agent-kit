---
description: Plan de la Fase 5 del front Angular del explorador - el estilo visual (.scss BEM con tokens de sistema, tokens de diseño y estado privado de cada componente, overrides de Material y fix previo del popover de referencias) para que la app se parezca al prototipo A-explorador; 24 tareas en 2 grupos.
---

# Fase 5 · Estilo visual

## Objetivo

Hasta aquí la app funciona pero **se ve cruda**: solo 9 de unos 100 componentes tienen `.scss` (y casi todos solo posicional) y Material solo tiene overrides de `card` y `dialog`. Esta fase le da el
aspecto del prototipo `human-spec/prototipos/A-explorador.html` **sin cambiar el comportamiento**:

1. **Sistema**: las escalas de espacio y de letra **redefinidas con pasos finos al principio y cada vez más separados**, las escalas que faltan (z-index, transiciones, opacidades, anchos de layout, tamaños de icono, tonos) y los mixins de tono; reset, tipografía y fondo base.
2. **Material**: un `*-overrides` por cada componente de Material que se usa (botón, botón de icono, campo, barra de progreso, snackbar, toolbar, sidenav, lista, pestañas, tabla) y ajuste de `card` y `dialog`.
3. **Cada componente** de `shared/ui`, `shared/common` y `features` con su `.scss` BEM (tokens de diseño `--<comp>-*` + estado privado `--<comp>-privateState-*`), portando `hs-core.css` y el `<style>` de
   `A-explorador.html`.
4. Un arreglo previo que bloquea ver el popover de referencias en `ng serve` (NG0919) y los pequeños ajustes que dejó pendientes la Fase 3.

**Esta fase sí se prueba en navegador** (comparación visual vista a vista contra el prototipo y sus capturas).

## Decisiones tomadas

Tomadas con el usuario en esta sesión:

- **Botón: solo Material con overrides.** Se **descarta ADR-04** (el botón propio `<button boton>`): todos los botones de la app son `matButton` / `matIconButton` y su aspecto sale de `mat.button-overrides` /
  `mat.icon-button-overrides` (tarea 03). No se crea ningún `mlt-boton`. La Fase 6 reescribe ADR-04 y la nota «la excepción es el botón» de `arquitectura.md` (ver «Qué documentar en la wiki»).
- **Fidelidad: redondear a las escalas del sistema.** Tamaños de letra, espacios, radios y colores del prototipo se pasan al token **más cercano** (tabla abajo); **no se añaden hex nuevos**. Las medidas sueltas del
  boceto (`wf-*`) van literales en la cabecera de su bloque, como dice la wiki.
- **Las escalas de espacio y de letra se redefinen** (decisión del usuario): no van de 4 en 4 ni de 2 en 2, sino con **pasos finos al principio y cada vez más separados** (una cuadrática lenta: entre 6 px y 8 px de
  padding hay diferencia visible, entre 40 y 42 no). La tarea 01 las cambia, **los índices cambian de valor** y migra los usos existentes para que todo se vea igual que hoy hasta que cada tarea lo afine:
  - espacio (`--mlt-sys-margin-N`, `--mlt-sys-padding-N`, `l-flex--gap-N`, `l-columns--gap-N`, `g--margin-*-N`, `g--padding-*-N`), índices 0-13: `0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64` px;
  - letra (`--mlt-sys-font-size-N`, `g--font-size-N`), índices 1-11: `10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32` px.
  - `width` (0, 1, 4, 8 … 40), `border-radius`, `border-width`, `box-shadow`, `font-weight` y `line-height` **no cambian**.
- **Regla de lectura de las tareas**: los números de token que citan las tareas (`padding-3`, `font-size-5`…) están ya expresados en la escala **nueva** pero convertidos mecánicamente desde los px de la escala vieja; **manda el valor
  del prototipo en px que la tarea cita entre paréntesis** (`13 → 14`, `10px`…): se elige el token **más cercano** de la escala nueva (13 px → `font-size-4`, 6 px → `padding-3`, 10 px → `padding-5`). Cuando no hay px, vale el token citado.
  Los `gN` que citan las tareas al describir las plantillas (`l-flex col g2`) son los de antes de la migración.
- **El fallo NG0919 se arregla ahora** (tarea 04, grupo A), para poder estilar y comprobar el popover en `ng serve`.

Tomadas al planificar (se derivan de la intención y de las reglas):

- **Tonos**: los seis tonos de `shared/ui/tono.ts` (`neutro`, `acento`, `peligro`, `exito`, `aviso`, `oscuro`) se definen **una sola vez** como tokens de sistema
  `--mlt-sys-tono-<tono>-{texto,fondo,borde,fuerte,sobre-fuerte}` y dos mixins en `s01_utilities/_mixins.scss` (`u.tonos-tokens($bloque)` y `u.tonos-estado($bloque)`) que cada componente con `--{tono}`
  (`aviso`, `chip`, `contador`, `etiqueta-seccion`, `llamada`, `punto`, `tarjeta`) llama en vez de copiar un `@each` (tarea 01).
- **Dónde van los tokens de un componente**: en el **elemento raíz del bloque**: `.c-x` si la clase BEM está en un elemento de su plantilla, `:host` si el bloque es el host (`host: { class: 'c-x' }`,
  layouts, robot). Con encapsulación emulada una regla `.c-x` solo alcanza la plantilla propia y el **host** de los hijos: para tocar el interior de un `mlt-*` hijo se **redefinen sus tokens de diseño desde
  el padre** (nunca `::ng-deep`, nunca su estado privado).
- **Material dentro de un componente**: si un cambio solo vale para una parte de la app se llama al mismo `mat.<comp>-overrides` **dentro del selector del componente** (ADR-02), con `@use '@angular/material' as mat;`.
- **Los `.scss` de las páginas no existen** (siguen sin él: colocan con `l-*` y `g--*`). Las páginas se ven bien si los componentes y `mlt-pagina`/`mlt-vista-partida` están bien estilados.
- **Se aplaza** a la Fase 6: reescribir ADR-04 y la wiki; la lista completa de tests del apartado «Calidad y cierre»; la comparación final de pulido.

### Tabla de redondeo del prototipo al sistema

| Prototipo | Sistema |
|---|---|
| `font-size` 9.5–10.5 / 11 / 11.5–12.5 / 13 / 13.5–14 / 15–16 / 17–18 | `--mlt-sys-font-size-1` / `-2` / `-3` / `-4` / `-5` / `-6` / `-7` (10, 11, 12, 13, 14, 16, 18 px) |
| `font-size` 20 / 22 / 24–26 / 28 / 30 | `-8` / `-8` / `-9` / `-10` / `-11` (20, 20, 24, 28, 32 px) |
| `font-weight` 500 / 600 / 700 / 800 | `--mlt-sys-font-weight-{medium,semibold,bold,black}` |
| `line-height` 1.2 / 1.45–1.5 / 1.55–1.6 | `--mlt-sys-line-height-{tight,normal,relaxed}` |
| `border-radius` 4–5 / 6–7 / 8–10 / 12 / 16 / 99 / 50% | `border-radius-3` / `-4` / `-5` / `-6` / `-7` / `-8` / `50%` |
| padding, margin, gap | el token más cercano de `0, 2, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64` (empate: el menor) con `--mlt-sys-padding-N` / `--mlt-sys-margin-N` (también para `gap`): 3 → 2/4, 5 → 4/6, 7 → 6/8, 9 → 8/10, 11 → 10/12, 14 → 12/16, 18 → 16/20, 22 → 20/24, 28 → 24/32, 36 → 32/40, 80 → 64 |
| borde 1 / 1.5px · 2px · 3–4px | `--mlt-sys-border-width-{fino,medio,grueso}` |
| `--shadow` · hover de tarjeta · popover y arrastre · diálogo | `--mlt-sys-box-shadow-{2,3,4,5}` |
| `--ink #1d2330` · `--muted #6b7385` · `--line #e3e6ee` · `--bg #f6f7fb` | `pizarra-1` · `pizarra-5` · `pizarra-8` · `pizarra-9` |
| `--panel #fff` | `blanco-9` |
| `--accent #4f46e5` · `--accent-soft #eef0ff` | `principal-4` · `principal-9` |
| `--alert #dc2626` · `#fef2f2` | `peligroso-4` · `peligroso-9` |
| verde `#16a34a` · ámbar `#d97706` / `#b45309` / `#fef3c7` | `correcto-4` · `aviso-4` / `aviso-3` / `aviso-9` |
| menú `#151a2d` · texto del menú `#c9cee0` · apagado `#8a91aa` · `#1f2540` | `pizarra-1` · `pizarra-7` · `pizarra-6` · `pizarra-2` |
| `#9aa1b5` · `#cfd4e2` · `#f7f8fb` / `#f1f3f8` / `#eef0f4` | `pizarra-6` · `pizarra-7` · `pizarra-9` |
| wireframe `--wf-bg #fafafa` · `--wf-ink #555` · `--wf-box #e6e6e6` · `--wf-line #c9c9c9` | `blanco-7` · `gris-4` · `gris-8` · `gris-7` |

Los nombres de gama son los de `--mlt-sys-color-<gama>-N` (1 el más oscuro, 9 el más claro; `principal` = indigo, `peligroso` = rojo, `correcto` = verde, `aviso` = amarillo, `pizarra` y `gris` neutros).

### Tokens de sistema nuevos (los crea la tarea 01; el resto de tareas los usan por su nombre)

| Token | Valores |
|---|---|
| `--mlt-sys-z-index-{arrastre, fijo, robot}` | 5 · 900 · 1100 |
| `--mlt-sys-transicion-{rapida, normal}` | `120ms ease` · `200ms ease` |
| `--mlt-sys-opacity-{fantasma, apagado, fuera, deshabilitado}` | .12 · .25 · .55 · .45 |
| `--mlt-sys-icon-size-{1..5}` | 14 · 16 · 18 · 20 · 24 px |
| `--mlt-sys-letter-spacing-{normal, medio, ancho}` | 0 · .03em · .05em |
| `--mlt-sys-ancho-{menu, lista, pagina, popover, caja-diagrama, caja-diagrama-ancha, rejilla-estrecha, rejilla-normal, rejilla-ancha}` | 232 · 240 · 1100 · 360 · 210 · 320 · 180 · 260 · 360 px |
| `--mlt-sys-tono-<tono>-{texto, fondo, borde, fuerte, sobre-fuerte}` | por tono (ver tarea 01) |

## Reglas generales de la fase

Valen para todas las tareas.

- **Prototipo**: `human-spec/prototipos/src/A-explorador.html` (`A`; el `<style>` son las líneas 8-258 y los render empiezan en la 261), `src/hs-core.css` (`C`) y `src/hs-core.js`. Las capturas están en
  `human-spec/prototipos/capturas/A-explorador_*.png`. **Las líneas que citan las tareas son de `src/`** (no del `A-explorador.html` generado de la carpeta superior, que tiene 6131 líneas).
- **Qué es «hecho» en un componente**: un `<nombre>.scss` junto al `.ts` + `styleUrl: './<nombre>.scss'` en su `@Component` (el único cambio permitido en el `.ts`). Se puede **añadir** alguna clase BEM a la
  plantilla si hace falta un gancho; **no** se cambian selectores, inputs, outputs, lógica, `data-ask` ni atributos de accesibilidad.
- **Estructura del bloque** (`agents_wiki/front/sistema-diseno/tokens.md`, ejemplo `examples/_c-boton.scss`, referencia viva `shared/ui/componentes/dialogo/dialogo.scss` y `shared/ui/layout/rejilla/rejilla.scss`):
  1. **Tokens de diseño** `--<comp>-*`: un valor cada uno; por defecto un `var(--mlt-sys-*)`. Un token por color/tamaño/variante.
  2. **Estado privado** `--<comp>-privateState-*`: lo que le toca ahora (valores por defecto).
  3. **Propiedades CSS**: solo usan tokens de diseño y estado privado, nunca un `--mlt-sys-*` directo ni un número.
  4. **Modificadores** (`&--tono`, `&--pequeno`…) y pseudoclases (`:hover`, `:focus-visible`): **solo cambian estado privado**.
  Para los tonos: `@include u.tonos-tokens('<bloque>')` junto a los tokens y `@include u.tonos-estado('<bloque>')` junto a los modificadores (tarea 01).
- **Ningún número mágico**: valores = `var(--mlt-sys-*)`, palabras clave (`0`, `auto`, `none`, `100%`, `inherit`, `currentColor`, `transparent`, `1fr`) o geometría pura (`inset: 0`, `translate(-50%, -50%)`). Si no hay
  token de sistema que sirva (medidas del boceto, el 6.5px de una miniatura) el literal va **como token de diseño en la cabecera del bloque** con un comentario `// medida del prototipo, sin token de sistema`.
  Un `@media` usa el breakpoint de `u.$breakpoints` con `map.get` (nunca `px`; un `@media` no admite `var()`), como `dos-paneles.scss`.
- **Colores por su función** (`principal`, `peligroso`, `correcto`, `aviso`, `pizarra`, `blanco`, `gris`); texto con contraste ≥ 4.5:1 sobre su fondo.
- **`@use`**: para utilidades `@use '<ruta relativa hasta src>/styles/s01_utilities/index' as u;` (ver `dos-paneles.scss`) y `@use 'sass:map';` si hace falta; para Material `@use '@angular/material' as mat;`.
- **Interacción**: lo pulsable lleva `cursor: pointer`, `:hover` y `:focus-visible` con un contorno visible (`principal`); las transiciones usan `--mlt-sys-transicion-*`.
- **Presupuesto de estilo**: cada `.scss` de componente < **4 kB compilado** (aviso del budget `anyComponentStyle` en producción; error a 8 kB). Si no cabe, se reparte (el boceto va en dos componentes).
- **Layouts**: `display: flex/grid` solo en los `l-*` y en `shared/ui/layout/`; un componente no lo escribe para colocar hijos si `l-flex`/`l-columns`/`l-extremo` lo resuelven en la plantilla. Excepciones justificadas
  (rejilla de un nodo, una tabla de datos, el boceto) se anotan con un comentario.
- **Imports permitidos** y convenciones del código (PascalCase sin `Component`, `mlt-`, `inject()`, `input()`, `@if/@for`, comillas simples, comentarios en español): igual que las fases anteriores.
- **Tests**: los `.spec.ts` los escribe el paso de tests de `do-implementar-fase`, **no el implementador**. Una tarea de solo estilo no añade tests; si cambia `.html`/`.ts` (tareas 04, 06, 10, 14, 16, 24)
  los tests de ese componente se **actualizan sin debilitarlos**. Los existentes deben seguir en verde.
- **No hacer commits.** No tocar la wiki ni los planes. No tocar nada fuera de los ficheros de la tarea. Si una tarea descubre que falta un token, **no lo inventa**: lo anota en su informe para que la
  tarea 01 lo añada (o usa el más cercano de la tabla de redondeo).

## Tareas

- [x] 01 · escalas de espacio y letra nuevas (con migración de usos), escalas que faltan, tonos y mixins → 01-escalas-tonos.md · depende de: — · grupo: A
- [x] 02 · base global: reset, tipografía, fondo y fuentes → 02-base-global.md · depende de: — · grupo: A
- [x] 03 · overrides de Material (botón, campo, progreso, snackbar, toolbar, sidenav, lista, pestañas, tabla, card, dialog) → 03-overrides-material.md · depende de: — · grupo: A
- [x] 04 · arreglo de NG0919 en el popover de referencias → 04-ng0919-forwardref.md · depende de: — · grupo: A
- [x] 05 · layouts con tokens (pagina, rejilla, vista-partida, dos-paneles) → 05-layouts.md · depende de: 01 · grupo: B
- [x] 06 · bloques de texto (aviso, nota, texto, mensajes, llamada, cargando) → 06-bloques-texto.md · depende de: 01 · grupo: B
- [x] 07 · insignias (chip, contador, punto) → 07-insignias.md · depende de: 01 · grupo: B
- [x] 08 · check, etiqueta-seccion y fila-dato → 08-check-etiqueta-fila.md · depende de: 01 · grupo: B
- [x] 09 · tarjeta y titulo → 09-tarjeta-titulo.md · depende de: 01, 03 · grupo: B
- [x] 10 · tabla, pestanas y vista-partida-item → 10-tabla-pestanas-item.md · depende de: 01, 03 · grupo: B
- [x] 11 · progreso-barra y progreso-rueda → 11-progreso-barra-rueda.md · depende de: 01 · grupo: B
- [x] 12 · campo-edicion, popover, boton-flotante y dialogo → 12-campo-popover-flotante-dialogo.md · depende de: 01, 03 · grupo: B
- [x] 13 · diagrama → 13-diagrama.md · depende de: 01 · grupo: B
- [x] 14 · marco (main-layout, cabecera, menu-lateral, pie) → 14-marco.md · depende de: 01, 03 · grupo: B
- [x] 15 · cabecera-panel, colocacion-automatica y revision-check/progreso → 15-cabecera-panel-revision.md · depende de: 01 · grupo: B
- [x] 16 · dialogo-peticion y robot → 16-dialogo-peticion-robot.md · depende de: 01, 03 · grupo: B
- [x] 17 · referencia (ref, chip-tipo, texto-enlazado, ref-popover, operacion-enlace) → 17-referencia.md · depende de: 01, 04 · grupo: B
- [x] 18 · regla, requisito, contexto y actor → 18-reglas-requisitos-contexto-actor.md · depende de: 01 · grupo: B
- [x] 19 · entidad (ficha-entidad, operacion, diagrama-entidades) → 19-entidad.md · depende de: 01 · grupo: B
- [x] 20 · pantalla (tarjeta-pantalla, ficha-pantalla, accion-pantalla, alternativa, diagrama-pantallas) → 20-pantalla.md · depende de: 01 · grupo: B
- [x] 21 · boceto (wireframe y wireframe-componente) → 21-boceto.md · depende de: 01 · grupo: B
- [x] 22 · caso de uso (caso-arbol, caso-pane, escenario) → 22-caso-uso.md · depende de: 01 · grupo: B
- [x] 23 · estado, progreso y pendiente → 23-estado-progreso-pendiente.md · depende de: 01, 03 · grupo: B
- [x] 24 · `ask` de los diagramas con comillas → 24-ask-diagramas.md · depende de: — · grupo: B

## Orden y paralelismo

- **Grupo A** (01 a 04): independientes entre sí, en paralelo. 01 es el que desbloquea al resto; 03 define el aspecto de Material.
- **Grupo B** (05 a 24, cuando A esté terminado y `ng build` en verde): independientes entre sí, en paralelo (se pueden juntar en un subagente sin cambiar los ficheros de cada tarea; reparto sugerido: 05+06,
  07+08, 09+10, 11+12+13, 14+15+16, 17+18, 19+20, 21, 22, 23+24).
- Cambios sobre código de fases anteriores (cada uno es una tarea propia): 01 (`styles/` de la Fase 0, y la migración de `l-flex--gap-N` de las plantillas y de los `var(--mlt-sys-margin|padding|font-size-N)` de los `.scss` existentes a las escalas nuevas), 02 (`index.html`, Fase 0), 03 (`_card.scss`/`_dialog.scss`, Fases 0-1), 04 (`ref`, `ref-popover`,
  `texto-enlazado`, `wireframe*`; Fases 1-2), 05 (los cuatro layouts, Fase 1), 06 (`mlt-cargando` usa `mlt-mensajes`), 10 (`mlt-vista-partida-item` pone el contenido antes del título), 12 (`mlt-campo-edicion`
  `appearance="outline"`), 14 (`menu-lateral` marca la opción activa con `[activated]`), 16 y 23 (`matButton` de texto → `matButton="outlined"`) y 24 (`ask` de las páginas de diagrama, Fase 3).

## Comprobación

Desde la raíz del repo:

- `cd front && npx ng build --configuration development` (sin avisos ni dependencias circulares; `RefPopover` sigue saliendo en su chunk perezoso).
- `cd front && npx ng build` (**producción**, una vez al final: los presupuestos `anyComponentStyle` no deben dar aviso; si alguno lo da se reparte el `.scss`).
- `cd front && npx ng test --watch=false` (todos en verde; ninguno borrado ni debilitado).
- **En navegador** (Playwright con `playwright-core` en un directorio fuera del repo y el Chromium del sistema, headless con `--no-sandbox`; `cd front && npx ng serve`, **con HMR activo**: el popover de
  referencias debe abrirse sin NG0919), comparando con `human-spec/prototipos/A-explorador.html` y `prototipos/capturas/A-explorador_*.png` (aspecto **equivalente**, no píxel a píxel; las diferencias
  de redondeo de la tabla son esperadas):
  - Las 12 vistas con una captura de referencia (progreso, contexto, requisitos, actores, datos→entidades, diagramas, pantallas, casos, reglas, estados, pendiente): menú lateral oscuro con la opción
    activa en `principal`, cabecera, chips por tipo, tarjetas, vista partida con el elemento elegido resaltado.
  - Los diagramas de entidades/pantallas/estados (cajas, aristas, resaltado al pasar el ratón, caja seleccionada), el árbol de un caso (flechas rojas y ramas grises), el boceto de una pantalla grande y en
    miniatura, y la rueda de progreso.
  - El diálogo de detalle de entidad y de pantalla, el diálogo de petición con el robot (botón pequeño sobre una pieza y botón fijo) y el aviso de «Enviado»; el popover de referencias (clic en un `R-nn`, `VAL-nn`,
    `P-nn`).
  - Sin desbordes horizontales a 1280 px y a 800 px (menú en modo `over`), sin texto ilegible (contraste), sin errores en consola, foco visible con el teclado.
- **Capturas de pantalla de todo, prototipo contra app** (Playwright, mismo script): para **cada** vista y estado de la lista de abajo se hace una captura del prototipo
  (`file:///home/logongas/Documentos/desarrollo/human-spec/prototipos/A-explorador.html`, navegando con su hash `#progreso`, `#requisitos/R-03`, `#datos/Cuenta`…) y otra de la app
  (`http://localhost:4200`, ruta equivalente), **con el mismo viewport** (1440×900 y, para el menú en modo `over`, 800×900), esperando a que termine de cargar y de medir (`networkidle` + los diagramas y el
  árbol de casos ya dibujados) y sin animaciones en curso. Se guardan **fuera del repo** (p. ej. `/tmp/fase5-capturas/prototipo/<nombre>.png` y `/tmp/fase5-capturas/app/<nombre>.png`, mismo `<nombre>` en las dos).
  - **Qué se capturan**: las 12 vistas con su elemento por defecto y con uno elegido (p. ej. `requisitos/R-03`, `entidades/Cuenta`, `pantallas/P-03`, `casos/CU-04` en Flujo y en Escenarios, `reglas/VAL-04`,
    `estados/Retencion`, `pendiente`); los tres diagramas completos y uno con una caja resaltada (ratón encima); el diálogo de detalle de una entidad y de una pantalla; el popover de una referencia (`R`, `VAL`, `P`);
    el diálogo de petición abierto con el robot (pieza y botón fijo) y el aviso de «Enviado» (interceptando `POST /api/Peticion` con `200 {}`); el menú en modo `over` abierto; el estado con un check de revisado
    marcado y con uno «cambiado».
  - **Cómo se juzga**: no hace falta que sean idénticas píxel a píxel; el criterio es que **una persona que las vea lado a lado diga que son la misma aplicación** (mismo menú oscuro, mismos colores y tipos de letra
    en lo esencial, mismas piezas en el mismo orden, mismos chips y tarjetas, diagramas y árbol equivalentes). El implementador monta para cada par una imagen **lado a lado** (prototipo | app; con Playwright o
    `sharp`/ImageMagick si están disponibles) y la **mira** (herramienta `Read` sobre el PNG), anotando por vista «igual», «parecida con diferencias aceptables (redondeo de escala)» o «distinta» con el porqué.
  - Toda vista «distinta» (falta una pieza, mal colocada, desborde, color o contraste claramente otro, diagrama roto) **se corrige** (nueva vuelta sobre la tarea que la estila) y se vuelve a capturar; solo se
    aceptan diferencias que vengan de la tabla de redondeo o de lo que el front no implementa (`wf-go`/`wf-hints`). La lista de pares con su veredicto va en «Cómo ha quedado» de esta fase.
- Ningún `.scss` nuevo lleva un `px`/`rem`/`#hex`/`rgb()` suelto fuera de tokens de diseño comentados de la cabecera del bloque (se puede comprobar con `grep -nE '#[0-9a-fA-F]{3,8}\b|[0-9]px' <ficheros>`).

## Cómo ha quedado

**Resultado**: las 24 tareas hechas. `ng build` (desarrollo y producción) sin errores ni aviso `anyComponentStyle`; `ng test`: 131 ficheros / 1900 tests en verde (sin borrar ni debilitar ninguno).
Bundle inicial de producción: 506,93 kB frente al aviso de 500 kB (antes de la fase, 482,07 kB): **único aviso, sin decidir** (subir el presupuesto en `angular.json` o recortar estilos globales).
Hecho en 9 vueltas de implementar/verificar/probar en navegador.

**Ficheros**
- Estilos globales: `src/styles.scss`, `s01_utilities/_variables.scss` y `_mixins.scss` (escalas nuevas, `u.tonos-estado`, `u.tonos-tokens`), `s03_base/_reset.scss`, `_system-tokens.scss`, `_typography.scss` (cuerpo en `font-size-6`, 16 px) y `s02_vendor/material/` con 14 hojas (`_button`, `_icon-button`, `_form-field`, `_progress-bar`, `_snack-bar`, `_toolbar`, `_sidenav`, `_list`, `_tabs`, `_table`, `_card`, `_dialog`, `_icon`, `_sistema`).
- Un `.scss` BEM con tokens de diseño por cada componente de `shared` y de las features (los nuevos están sin seguimiento en git). Varios se reparten en dos o tres hojas con `styleUrls` para respetar los 4 kB por hoja: chip, tarjeta, diagrama, diagrama-entidades, wireframe, wireframe-componente, menu-lateral y caso-arbol; cada cabecera lo explica.
- Menú lateral: opciones con altura `auto` (`list-item-one-line-container-height`) y `[activated]` con `routerLinkActive`; miden 36/57 px frente a 37/56 del prototipo.

**Desvíos de lo planificado**
- Botón: solo Material con overrides (ADR-04 descartado).
- Sin diferencias aceptadas salvo: redondeo de escala, datos distintos (el prototipo parte con `vista.revisado` con marcas), `wf-go`/`wf-hints`, fuente Roboto, cabecera/pie/iconos del menú de la app, colocación automática de las cajas de los diagramas, robot en emoji, campo «Agente» del diálogo de petición, panel de herdr.
- «Qué duele hoy» (contexto) usa tono neutro; leyenda de progreso añadida; «Confirmar» de pendiente es `outlined`.
- `mlt-vista-partida` apila por debajo de `fulldesktop` (992) y no de `desktop` (768), porque el menú flota hasta 900.
- `ficha-entidad.scss` usa `$ancho-dos-columnas: 680px` en un `@container` (no admite `var()`); la ficha de pantalla usa el breakpoint tablet (576). Sin alinear.
- El tono `aviso` usa `fuerte = aviso-3` por contraste; `u.tonos-estado` emite solo los tonos y roles que usa cada componente.
- `recurso.ts`: se corrigió `[object Object]` (función `mensajeDeError` con su spec).
- `dialogo-peticion-service.ts`: `autoFocus: '.c-campo-edicion__area'` en vez de `'dialog'`.
- `mlt-titulo` oculta el subtítulo vacío (`:empty`); se quitó el relleno lateral de `main-layout` (lo pone `mlt-pagina`, 32 px).
- Menor sin hacer: el contador de Escenarios muestra «7» y el prototipo «(7)».

**Pares prototipo/app (1440×900, capturas lado a lado) y veredicto**
- «Igual o parecida con diferencias aceptables»: progreso, contexto, requisitos (+R-03), actores (+VISA), entidades (+Cuenta, a 1280 y 1440), pantallas (+P-03, P-02), casos (+CU-04 Flujo y Escenarios), reglas (+VAL-04), estados (+Retencion), pendiente (+Q-01), diagramas de entidades y de pantallas, diálogos de entidad y de pantalla, popover de referencias (sin NG0919), diálogo de petición con robot y aviso «Enviado», check revisado/cambiado, menú `over` a 800.
- Ninguna «distinta» pendiente. Tamaños de letra medidos con `getComputedStyle` sobre ~900 textos de 16 vistas: solo difieren por el redondeo de escala (≤1 px) y el wireframe escalado.
- Sin desborde horizontal a 1280 y 800, consola sin errores, foco visible con Tab, error de carga forzado correcto.

## Qué documentar en la wiki

(Lo rellena `do-implementar-fase`; la Fase 6 lo escribe con `k-wiki`.) Ya sabido al planificar, para que no se pierda:

- **`ADR.md`**: **sustituir ADR-04** (el botón propio) por la decisión contraria: los botones son `matButton`/`matIconButton` personalizados con `mat.button-overrides` e `icon-button-overrides`, sin
  componente propio (alternativa descartada: botón propio con BEM y tokens, que obligaba a reescribir 8 usos y duplicaba lo que Material ya da con accesibilidad). Añadir: los **tonos** son tokens de
  sistema + mixins compartidos y no se copian por componente; el popover de referencias rompe su ciclo de imports con `forwardRef` (o lo que decida la tarea 04) porque `ng serve` con HMR no difiere las
  dependencias del `@defer`.
- **`arquitectura.md`**: quitar «La excepción es el botón (`<button boton>`)» y la tabla/regla que lo mencione; añadir que los tokens de un componente se declaran en su elemento raíz (`.c-x` o `:host`) y que el
  interior de un `mlt-*` hijo se personaliza redefiniendo sus tokens de diseño, no con `::ng-deep`.
- **`sistema-diseno/tokens.md`, `examples/_variables.scss`, `examples/_system-tokens.scss`**: las escalas de espacio (14 pasos) y letra (11) **no lineales** (pasos finos al principio, cada vez más separados) y por qué; las escalas que el front ya tiene y la wiki no (`font-weight`, `line-height`, `border-width`, `box-shadow`,
  `border-radius` de 8 valores, `indigo`/`pizarra`/`correcto`/`aviso`, `principal` = indigo) más las nuevas de esta fase (z-index, transición, opacidad, icon-size, letter-spacing, ancho, tono).
- **`sistema-diseno/carpetas.md`**: los `_<componente>.scss` de `s02_vendor/material/` que hay ahora; `examples/_card.scss` y `_dialog.scss` de la wiki difieren del front (radio 6 frente a 4): decidir cuál es la plantilla.
- **`sistema-diseno/examples/_c-boton.scss`**: sigue valiendo como ejemplo de un componente con estados y modificadores, pero ya no hay `c-boton` en la app: decir de qué componente real se copia (p. ej. `mlt-chip`).
- **`dialogo/`**: nada (el marco del diálogo se copia de su plantilla), salvo el radio de `_dialog.scss` si se unifica.
- **`glosario.md`**: **tono** (variante de color de un componente genérico: `neutro`, `acento`, `peligro`, `exito`, `aviso`, `oscuro`).
- **Añadir tras la implementación**: los tokens `font-size`/`espacio` de la escala nueva (cuerpo en `font-size-6`); `mat-stretch-tabs=false` en las pestañas; `etiquetasAlResaltar` del diagrama; `mlt-chip` con `tamano="grande"` y `contorno`; `mlt-etiqueta-seccion` con `mayusculas`; `autoFocus` por selector en los diálogos (apartado de la convención `'dialog'` de la wiki de diálogos); `mensajeDeError` de `recurso.ts`; las hojas repartidas con `styleUrls` por el límite de 4 kB; `list-item-one-line-container-height: auto` para las opciones del menú; `u.tonos-estado` frente a `u.tonos-tokens`.

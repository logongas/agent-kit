---
description: Cómo se está probando la fase 5 del front y dónde se quedó.
---

# Cómo se está probando la Fase 5 (y dónde se quedó)

Nota para retomar en una sesión nueva con `/do-implementar-fase 5`. No es parte del plan: es el estado de la comprobación.
Nada está marcado ni commiteado: `tareas.md` y `fases.md` siguen con la Fase 5 como «Planificada» y sin «Implementada».

## Dónde se quedó

- **Vueltas gastadas: 8** de las permitidas (3 del skill + 3 + 4 que autorizó el usuario; quedan **2**: vueltas 9 y 10). Si hay que
  pedir más, preguntar.
- El código de las 24 tareas está escrito (grupos A y B) y compila. `ng test`: 131 ficheros / 1900 tests en verde (sin borrar
  ni debilitar ninguno). Build de producción sin aviso `anyComponentStyle`.
- **Interrumpido a mitad**: el agente «Vuelta 8: tipografía base y menú» se paró a la fuerza. Sus ficheros pueden estar a medias:
  `front/src/styles.scss`, `front/src/styles/s03_base/_typography.scss` (y `_reset.scss`, `_system-tokens.scss` de la tarea 02/01),
  `front/src/styles/s02_vendor/material/_list.scss`, `front/src/app/shared/common/menu-lateral/*`. Mirar `git diff` de esos
  ficheros: no se sabe si ya se tocó el tamaño base del cuerpo ni la altura de las opciones del menú.
- El `ng serve` está parado (se arranca de nuevo con `cd front && npx ng serve --port 4200`, con HMR).

## Lo que queda por hacer (vuelta 8, pendiente)

1. **Tamaño de letra del cuerpo**: prototipo 16 px, app 14 px (descripción de vista, filas de requisito, títulos de tarjeta de
   lista, «Cliente particular»…). La tarea 02 puso `html` en `font-size-5` (14 px). Manda el px del prototipo: medir con
   `getComputedStyle(...).fontSize` en prototipo y app unas 15 piezas (/requisitos, /actores, /reglas, /contexto, /pendiente)
   y corregir la base y los componentes cuyo token dé 14 donde el prototipo da 15-16 (tabla: 15-16 → `font-size-6`).
   No tocar `contador.scss` (3950 B), `diagrama-aristas.scss` (3945 B) ni `tarjeta.scss` (3922 B): están al límite de 4000 B;
   cambiar tamaños desde el padre redefiniendo tokens.
2. **Altura de las opciones del menú lateral**: ~48 px en la app, ~37 px en el prototipo. Con `mat.list-overrides`
   (`s02_vendor/material/_list.scss` o `menu-lateral.scss`). Comprobar a 1440 y con el menú `over` a 800.
3. Menores sin hacer: contador de Escenarios «7» en vez de «(7)» (toca plantilla/tests); la ficha de entidad y la de pantalla tienen
   umbrales de dos columnas distintos (680 px frente a tablet 576): opcional alinearlos.

Después: verificador de solo lectura + comparación en navegador (ver abajo). Si sale limpio → «Si todo pasa» del skill.

## Decisiones tomadas por el camino (no volver a discutirlas)

- Botón: solo Material con overrides; ADR-04 descartado (lo reescribe la Fase 6).
- Sin diferencias aceptadas que no sean: redondeo de escala, datos distintos (el prototipo parte con `vista.revisado` con marcas,
  la app con `{}`), `wf-go`/`wf-hints`, fuente Roboto, cabecera/pie/iconos del menú de la app, colocación automática de cajas de los
  diagramas, robot en emoji 🤖, campo «Agente» y foco del textarea del diálogo de petición (ya se enfoca el textarea), panel de herdr.
- «Qué duele hoy» en contexto usa tono neutro (el prototipo `.pain` tiene un borde `--line`, no rojo): cambio sobre la Fase 2,
  test actualizado. Leyenda de progreso añadida (el prototipo la tiene). «Confirmar» de pendiente es `outlined`.
- `mlt-vista-partida` apila por debajo de `fulldesktop` (992) en vez de `desktop` (768): el prototipo apila hasta 900 y la app
  tiene el menú flotante hasta 900.
- `ficha-entidad.scss` usa `$ancho-dos-columnas: 680px` en un `@container` (no admite `var()` y 680 no está en `u.$breakpoints`).
- El tono `aviso` usa `fuerte = aviso-3` (contraste). El mixin `u.tonos-estado` se rediseñó: solo emite los tonos/roles que usa
  cada componente y omite el tono por defecto. `u.tonos-tokens` solo lo usan los componentes que necesitan personalizar el tono.
- Varios componentes reparten su `.scss` en dos o tres hojas con `styleUrls` para cumplir 4 kB por fichero (chip, tarjeta, diagrama,
  diagrama-entidades, wireframe, wireframe-componente, menu-lateral, caso-arbol): quedó comentado en cada cabecera. Revisar si el
  usuario lo acepta como criterio.
- `recurso.ts`: se corrigió `[object Object]` (nueva función `mensajeDeError`, con `recurso.spec.ts`).
- `autoFocus: '.c-campo-edicion__area'` en `dialogo-peticion-service.ts` (se aparta de la convención `'dialog'` de la wiki de
  diálogos): documentar en la Fase 6.
- `mlt-titulo` oculta el subtítulo vacío (`:empty`), los títulos sin subtítulo son ~20 px más bajos en varias vistas.
- Se quitó el relleno lateral de `main-layout` (lo pone `mlt-pagina`, 32 px).

## Aviso pendiente de decidir con el usuario

- **Bundle inicial**: 506.9 kB frente al aviso de 500 kB (la base antes de la fase, 482.07 kB). Subir el presupuesto en `angular.json` o
  recortar estilos globales (probablemente los 11 overrides de Material y `styles.scss`).

## Cómo se prueba (el bucle del skill `do-implementar-fase`)

Por vuelta: **implementar** (subagentes por zona de ficheros disjuntos) → **verificar** (un agente de solo lectura, OK/KO por zona) →
si hay KO, otra vuelta sin gastar tests → **tests** (un agente escribe los `.spec.ts` de las tareas que cambian `.html`/`.ts`; nunca
se borran ni debilitan) → **ejecutar** (build + tests + navegador).

Comandos desde la raíz del repo:

- `cd front && npx ng build --configuration development`
- `cd front && npx ng test --watch=false` (esperado: 131 ficheros / 1900 tests)
- Producción para presupuestos, sin escribir en `dist`: `cd front && npx ng build --output-path /tmp/build-prod-X` (no debe salir
  ningún aviso `anyComponentStyle`; el único aviso aceptado hoy es el del bundle inicial).
- Tamaño de una hoja: `cd front && npx sass --style=compressed --load-path=src ruta/al/fichero.scss | wc -c` (< 4000 B).
- Scripts de verificación en `/tmp/ver5/` (`ciclos.js`: ciclos de tokens; `undef.js`: `var(--x)` sin definir; `c.js`: contrastes).
  Si `/tmp` se ha borrado hay que rehacerlos. Los `--mlt-sys-color-gris/principal` que lista `undef.js` son falsos positivos.

### Navegador (obligatorio en la Fase 5)

- `playwright-core` instalado fuera del repo en `/tmp/pw-fase5` (`npm i playwright-core`); Chromium del sistema
  `/usr/bin/chromium`, headless, `--no-sandbox`. ImageMagick disponible (`convert +append` para el lado a lado).
- La app: `cd front && npx ng serve --port 4200` (HMR activo: el popover de referencias debe abrirse sin NG0919).
- El prototipo: `file:///home/logongas/Documentos/desarrollo/human-spec/prototipos/A-explorador.html` (rutas por hash). Capturas de
  referencia: `/home/logongas/Documentos/desarrollo/human-spec/prototipos/capturas/A-explorador_*.png`.
- Se capturan prototipo y app a 1440×900 (y 1280 y 800 donde importe), se guardan en `/tmp/fase5-capturas/{prototipo,app,lado}/` y se
  **miran** con Read los lado a lado (prototipo | app). Veredicto por par: «igual», «parecida con diferencias aceptables» o
  «distinta» (esta última se corrige). Criterio: una persona diría que es la misma aplicación.
- Pares: progreso, contexto, requisitos (+R-03), actores (+VISA), entidades (+Cuenta, a 1280 y 1440), pantallas (+P-03, P-02),
  casos (+CU-04 Flujo y Escenarios), reglas (+VAL-04), estados (+Retencion, ratón sobre un estado), pendiente (+Q-01),
  diagramas de entidades y de pantallas (con ratón sobre una caja), diálogos de entidad (`?entidad=Cuenta`) y de pantalla
  (`?pantalla=P-03`), popover (R, VAL, P), diálogo de petición con el robot (pieza y botón fijo) y aviso «Enviado» (interceptar
  `POST /api/Peticion` con 200 `{}`), check revisado y cambiado (cambiar la huella en `localStorage`), menú `over` a 800×900.
- Comprobaciones sueltas: márgenes de cada vista (32 px a los lados, 24 px arriba), sin desborde horizontal a 1280 y 800
  (`document.scrollingElement.scrollWidth`), `/progreso` sin robot, consola sin errores (NG0919, 404 de chunks), foco visible con Tab,
  error de carga forzado (interceptar `/api/spec.json` → 500).
- Scripts de rondas anteriores (reutilizables): `/tmp/pw-fase5/shots.cjs`, `extra.cjs`, `/tmp/pw-fase5b/`, `/tmp/pw-fase5f/`,
  `/tmp/pw-fase5z/`, `/tmp/pw-fase5g/` a `/tmp/pw-fase5n/`.

## Al terminar con todo en verde (skill, apartados 5-7)

1. Marcar los checks de las 24 tareas en `tareas_fase5/tareas.md`, `- [x] Implementada` en la Fase 5 de `fases.md` y `[x]` en la
   línea de resumen de la Fase 5.
2. Rellenar en `tareas_fase5/tareas.md` «Cómo ha quedado» (ficheros y APIs reales; desvíos de arriba; lista de pares prototipo/app con
   su veredicto) y «Qué documentar en la wiki» (ya hay lista inicial; añadir: tokens de `font-size`/`espacio` de la escala nueva,
   `mat-stretch-tabs=false`, `etiquetasAlResaltar`, `mlt-chip` `tamano="grande"` y `contorno`, `mlt-etiqueta-seccion` `mayusculas`,
   `autoFocus` por selector, `mensajeDeError`, hojas repartidas con `styleUrls`).
3. No tocar la wiki (solo la Fase 6).
4. Commit con el skill `do-git-commit` (texto que describa la fase). Recordar parar `ng serve` y quitar worktrees temporales
   (`git worktree list` debe mostrar solo el principal).
5. Resumen final y sugerir `/do-planificar-siguiente-fase` (Fase 6).

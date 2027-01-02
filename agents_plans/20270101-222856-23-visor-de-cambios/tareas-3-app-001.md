---
description: Fase 1 de la app de human-code - el proyecto de Angular, la compilación a plantilla.html con letra e iconos dentro, la lectura del grafo y el marco de la pantalla.
---

# Fase 1 · La página

Deja el ejemplo abriéndose con `file://` en una página de Angular: la cabecera dice qué se compara, y están en su sitio el menú, el hueco del mapa, los filtros y la barra de estado, todavía sin contenido. Lo que se compila queda en git y los tests vigilan que no esté viejo.

- [✅] Crear el proyecto de Angular
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `human-code/lib/app/`, con su propio `package.json`, `pnpm-lock.yaml` y `pnpm-workspace.yaml` (con `allowBuilds` a `false` para lo que lo pida; sin ese fichero, pnpm lo tomaría por parte de `human-code/lib`). Las versiones, las que tiene instaladas `human-markdown/lib/front`, pero **exactas**. Sin router, sin `HttpClient` y sin zone.js. `.prettierrc`, `.editorconfig` y las opciones de `tsconfig`, como allí, más `strict`, `strictTemplates`, `rewriteRelativeImportExtensions` y la biblioteca `es2023`. `node_modules/`, `.angular/` y `dist/`, en un `.gitignore`.

  `angular.json`: `@angular/build:application`, prefijo `hc`, `outputHashing: none`, sin trozos y con un presupuesto inicial que deje pasar 2,5 MB (Shiki llega en la fase 5). `ng test`, con Vitest.

  `core/grafo/grafo-service.ts`: `GrafoService` lee el texto del `<script id="datos" type="application/json">`, comprueba que empieza por `{` y que `formato` es `FORMATO`, y da el `Grafo` y su `Arbol`. Si no puede, da un error con su motivo: no lleva datos, el formato es otro, o no se puede leer. Importa `grafo/index.ts` de verdad, sin copiar sus tipos.

  Tests: los tres errores y un grafo que vale. Hecha cuando `pnpm exec ng build` y `pnpm exec ng test --watch=false` acaban bien en `human-code/lib/app`.

- [✅] Poner los estilos, la letra y los iconos
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  `src/styles/`, con las capas `s01` a `s06` de `human-markdown/lib/front/src/styles`, **trayendo solo lo que esta app usa**: las escalas y gamas, los tokens (`--hc-sys-*`), el reset, la tipografía, `l-flex` y los retoques de Material de lo que sale en la página (barra, diálogo, lista, pestañas, check, radio, árbol, botón e icono).

  - **Letra**: Roboto, la variable de `@fontsource-variable/roboto`, solo el fichero latino, con `@font-face`. Va la primera en la familia: en human-markdown está la cuarta. La del código, `ui-monospace` y las del sistema.
  - **Iconos**: un fichero con la lista de los que se usan, importados como texto de `@material-symbols/svg-400/outlined/` y registrados en `MatIconRegistry` con `addSvgIconLiteral`. En las plantillas, `<mat-icon svgIcon="close" />`. Si `ng build` no sabe importar un `.svg` como texto, se usa su opción `loader` o se copian los SVG a un `.ts`, diciendo de dónde salen.

  Hecha cuando `ng build` acaba bien y en lo que deja no hay ninguna dirección `http` a una letra o un icono.

- [✅] Compilar la app en plantilla.html
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  Adaptar `human-code/lib/compilar.mjs` según [La plantilla](diseno/3-app.md#la-plantilla). Deja de llamar a esbuild: lanza `ng build` en una carpeta de salida temporal y mete en la página el JavaScript y el CSS que salgan. Falla si sale más de un JavaScript: alguien ha usado carga diferida.

  - La página base conserva los huecos `/*CSS*/`, `/*JS*/` y `/*DATOS*/`, cada uno una sola vez, y `<meta name="human-code" content="formato=1">` **tal cual**: lo lee `construir.py`. Lo que deje `ng build` como `index.html` no se usa.
  - El código va en un `<script type="module">` en línea, con los cambios de `<` que ya hace `compilar.mjs`. La letra, como `data:` dentro del CSS.
  - La política de seguridad no deja pedir nada por la red: `default-src 'none'`, los estilos y el código en línea, `img-src data:` y `font-src data:`.
  - `--comprobar` sigue compilando y comparando los bytes, sin tocar nada. El aviso «plantilla.html ha cambiado: va en el commit» se queda.
  - Si Angular no puede arrancar o `GrafoService` da un error, la página lo dice con palabras y con lo que hay que hacer, nunca en blanco.

  Quitar `esbuild` de `human-code/lib/package.json` solo si ya no lo usa nadie (lo usa la página de prueba del visualizador).

  Hecha cuando `node compilar.mjs` dos veces seguidas da los mismos bytes, `node compilar.mjs --comprobar` acaba bien y falla si se cambia una letra de la plantilla, y siguen pasando los tests de `construir.py`.

- [✅] Unir la app a las recetas de just
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas). Cargar antes el skill `k-just`.

  - `scripts/setup.sh`: instalar las dependencias de `human-code/lib/app`.
  - `scripts/build.sh`: después de los tipos, `node compilar.mjs`. Corregir el comentario que dice que no hay página.
  - `scripts/test-offline-fast.sh`: un bloque con los tests de la app (`ng test --watch=false`) y otro, «human-code/lib/plantilla.html, al día», con `node compilar.mjs --comprobar`.
  - `scripts/lib/comun.sh`: entrar en la app, avisando si faltan sus dependencias, como `entrar_human_code`.
  - Los comentarios de `justfile`, si dejan de ser ciertos.

  `test-offline-slow.sh` se cambia en la fase 2, cuando haya tests de navegador: con el patrón vacío, su bloque falla.

  Hecha cuando `just build` deja la plantilla al día y `just test-offline-fast` pasa y enseña los dos bloques nuevos.

- [✅] Hacer el marco de la pantalla
  Sigue las [reglas de todas las tareas](tareas-3-app.md#reglas-de-todas-las-tareas).

  En `shared/common/`: `main-layout` (cabecera arriba, menú de unos 230 px, centro, filtros de unos 262 px y barra de estado abajo, como en [app-pantalla.png](diseno/referencias/app-pantalla.png)), `cabecera` (el cuadrado «HC», «human-code» y debajo `comparacion.titulo`, y nada más), `menu-lateral` y `barra-estado`. En `shared/ui/`, el `panel` de la derecha: tarjeta blanca con su título. En `features/mapa/paginas/mapa/`, la única página, que los une.

  - Ocupa la ventana entera y no se desplaza: el menú y los filtros, si no caben, cada uno por su lado. Por debajo de 1000 px de ancho, desplazamiento horizontal; no se esconde nada.
  - `menu-lateral` recibe un árbol de opciones (`{ id, nombre, hijas? }`) y la elegida, y avisa al pulsar. **Sabe pintar hijas** aunque hoy la lista sea plana. Aquí sale con «Todo el código» y las `vistas`, en el orden del JSON; elegir una ya la marca.
  - En el centro, de momento, el fondo oscuro del mapa.

  Tests: el menú con y sin vistas, con hijas, y que avisa de la elegida. Hecha cuando pasan y la página se parece a la imagen a 1600×900 y a 1280×800, mirándola.

- [✅] Comprobar que la fase funciona
  Lanzar desde la raíz `just build` y `just test-offline-fast`: los dos acaban bien, con los bloques de la app.

  Construir el ejemplo en una carpeta temporal (`python3 -B human-code/lib/escaner/construir.py human-code/example <temporal>/human-code.html`) y abrirlo con `file://` en Chromium, a 1600×900 y 1280×800: la cabecera dice «Rama 23», salen las 13 vistas, la letra es Roboto, no hay errores en la consola ni peticiones por la red. Abrir también `plantilla.html` sin datos y una copia con otro `formato`: las dos lo dicen. Apuntar en el informe lo que pesa. Borrar lo temporal.

- [✅] Actualizar la wiki con la página
  Cargar el skill `k-wiki` y seguirlo. Lo de la fase 1 de [Documentación](tareas-3-app.md#documentación): `plantilla.md`, la página nueva `app.md`, el ADR-09, el ADR-08 e `index.md`. La wiki no cita los planes. Hecha cuando lo que afirma se ve en el código.

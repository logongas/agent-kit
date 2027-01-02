---
description: Diseño de human-code, un visor que enseña, en un mapa isométrico de carpetas y ficheros, qué ha cambiado una rama y cómo está construida, dividido en cuatro piezas (el JSON del grafo, el visualizador, la app y el escáner) más un skill que elige las vistas, en human-code/.
---

# human-code: visor de los cambios de una rama

Se llama así por human-markdown: aquel enseña Markdown a las personas y este les enseña código. human-markdown da una idea de lo que se quiere, pero no es el modelo a seguir.

Una página en la que se ve qué ha cambiado una rama y cómo está construido lo que ha cambiado, entrando poco a poco: carpetas, componentes, código y la palabra exacta que es distinta.

## Intención

Al terminar una rama hecha por un agente hay que entender qué se ha hecho, y el diff no sirve: la rama 23 del [proyecto de prueba](#el-proyecto-de-prueba) toca más de 400 ficheros y el diff les da a todos el mismo peso. Quien revisa piensa en **carpetas** y en **componentes**, y también en las pantallas que ve el usuario, pero ninguna herramienta une esas tres cosas.

Dos hechos mandan en todo el diseño:

- **Casi todo lo que cambia es repetido.** En la rama 23, comunidad, provincia y municipio son casi la misma receta tres veces. Lo que hay que mirar es lo que se sale de ella.
- **La persona no retiene lo que acaba de leer.** Lo que haya que comparar tiene que verse a la vez, y nada que afecte a lo que se ve puede estar escondido.

Al acabar, la persona abre una página al terminar una rama y puede: ver qué carpetas han cambiado y cuánto; entender cada forma de hacer las cosas con un ejemplo real; seguir una acción desde la pantalla hasta la base de datos; y llegar al código y al diff sin salir de ahí.

## Contexto

### Las cuatro piezas

```
 código + git ──> 4. ESCÁNER ──> 1. grafo.json ──> 3. APP ──mostrar(estado)──> 2. VISUALIZADOR
                                      ^                <──avisos (pulsar, abrir…)──
                     vistas.json, del skill
```

| Anexo | Qué es | Qué no sabe |
|---|---|---|
| [1. El JSON del grafo](diseno/1-grafo-json.md) | El contrato entre las demás: nodos, relaciones, ficheros, pantallas y vistas | Nada de Angular, Spring ni de dibujos |
| [2. El visualizador](diseno/2-visualizador.md) | Pinta el grafo en isométrico según lo que se le pide | Qué es un filtro, una captura o un diff |
| [3. La app](diseno/3-app.md) | Decide qué se muestra: vistas, filtros, código, diff | Cómo se coloca o se dibuja nada |
| [4. El escáner](diseno/4-escaner.md) | Saca el JSON del código y del diff | Qué es importante para la persona |

Las vistas de arquitectura, los recorridos y la lista de «qué mirar» exigen criterio, y no los saca ninguna de las cuatro: los escribe la IA con un **skill** aparte, que lee `grafo.json` y la wiki y deja `vistas.json`. El escáner lo comprueba y lo une al grafo.

Los anexos son el contrato: dicen qué hace cada pieza. Cómo está hecho por dentro el visualizador, con sus algoritmos y sus medidas, está en [arquitectura-visualizador](notas/arquitectura-visualizador.md).

Lo propio de cada lenguaje está solo en el escáner. El visualizador no cambia nunca su estado por su cuenta: avisa a la app, y la app le manda el estado nuevo. Así lo que dice la app de lo que se ve no puede mentir.

### Lo que se probó

Antes de este diseño se hicieron prototipos con los datos reales de la rama 23: 156 piezas, 46 carpetas y 399 relaciones, de front y back. Lo aprovechable está en [`diseno/referencias/`](#referencias).

**Funcionó**
- El mapa con carpetas que se abren y se cierran, el diff «línea sobre línea» (comprobado en los 43 ficheros cambiados), las ocho pantallas con sus zonas, y unir front y back por la URL: no quedó ninguna suelta.
- Que las vistas sean datos que pinta un solo motor: 13 vistas sin código propio de cada una.
- Comprobar al construir que cada salto de una vista existe en el código, que cada zona de una captura está en las plantillas y que cada línea citada existe.

**Falló o engaña**
- **Ver todas las flechas a la vez.** Con todo cerrado sale una maraña, y no es por la colocación: hay demasiadas relaciones (`capturas-prototipo/07-todo-cerrado.png`).
- **«Abrir todo».** Son 70 rótulos sin sitio.
- **Una flecha falsa de doble sentido** entre `shared` y `trabajador`, en el back. `TrabajadorModuleImpl` implementa la interfaz `ComprobadorUsuario` de `shared`, y el prototipo pintaba esa relación al revés, como si `shared` dependiera de `trabajador`. Mezclaba «depende de» con «por aquí pasa la ejecución».
- **El hilo enciende de más.** Sigue los `import`, así que en «Una provincia» marca el selector de comunidad, que ahí no se ve. Dice qué puede verse afectado, no qué se ve.
- **La altura no dice lo que importa.** `municipio-listado`, lo que hay que mirar, tiene 87 líneas cambiadas; los diálogos de detalle, que son receta, entre 156 y 186. Lo que dice dónde mirar es el color.
- **«Es igual» casi nunca es del todo cierto.** El código de una provincia no se puede cambiar si tiene municipios, pero el de una comunidad sí, aunque tenga provincias.
- **Las vistas en el mapa pierden la comparación.** El dibujo suelto (`paginado-suelto.png`) tenía detrás el listado normal; en el mapa solo queda un «+».
- **Los rótulos** son lo primero que se queda sin sitio: con unos 8 por carpeta ya necesitan líneas guía.
- **El tamaño.** La página pesa 4 MB (0,8 comprimida), casi todo por llevar el código ya coloreado dos veces.
- **Se comparaba con `HEAD`.** Salió bien porque en la rama 23 todo estaba sin commitear; con los cambios commiteados, el diff saldría vacío.

**Medidas de la colocación** (cerrado / vista del paginado / `api` centrada):

| Forma | Cruces | Flechas sobre bloques | Largo | Parejas que cambian de lado |
|---|---|---|---|---|
| A mano | 23/0/0 | 11/0/3 | 220/57/59 | 4 de 120 |
| dagre, recalculando en cada vista | 29/0/0 | 6/3/5 | 204/68/67 | 48 |
| ELK, recalculando en cada vista | 14/1/0 | 0/0/0 | 425/106/60 | 46 |
| ELK una vez y orden fijo | 22/0/0 | 0/0/0 | 193/39/47 | 0 |

Todo esto se midió **con las figuras antiguas**. Con las nuevas está en [lo siguiente](#lo-primero-volver-a-medir).

### Lo primero: volver a medir

Los edificios de ahora son más altos que los bloques de la prueba, así que tapan más suelo, flechas y rótulos. Se ha vuelto a medir con un prototipo y los datos de la rama 23, y **la colocación aguanta**: con un algoritmo propio, sin ELK, y orden fijo.

| Caso | Cruces | Flechas sobre edificios | Largo | Parejas que cambian de lado |
|---|---|---|---|---|
| Cerrado / paginado / `api` centrada | 17/0/0 | 0/0/0 | 217/54/50 | 0 |

Lo único peor que «ELK una vez y orden fijo» es el largo. Los casos se rehicieron, así que la comparación es aproximada. Ningún rótulo tapa a otro y no se pierde ningún paso ([todas las medidas](notas/arquitectura-visualizador.md#2-dónde-se-calcula-el-orden)).

Ese prototipo se borró y suponía el `flujo` de algunas relaciones. Por eso, al construir el visualizador, **lo primero sigue siendo medir**, ya con el código y los datos de verdad: si una flecha pisa un edificio o sale claramente peor, se ajustan los huecos y los costes antes de seguir.

### Dónde vive

En agent-kit, en `human-code/`, al nivel de `human-markdown/`. No depende de ningún proyecto: lo que sabe del que mira (qué carpetas mirar, qué pantallas capturar) está en la configuración de ese proyecto, `human-code.config.json`. Como en las demás herramientas del kit, en su raíz solo está lo que se lanza, y el código va en `lib/`:

```
human-code/
├── human-code.sh, .cmd      <- el comando: capturar, escanear, validar y construir
├── README.md                <- para quien lo usa
├── example/                 <- la rama 23: grafo.json, vistas.json, capturas y configuración. Son datos de prueba
└── lib/
    ├── package.json         <- para grafo y visualizador
    ├── compilar.mjs         <- hace la plantilla y comprueba que no está vieja
    ├── plantilla.html       <- la página compilada, sin datos, en git
    ├── grafo/               <- 1. los tipos de TypeScript del JSON y funciones para recorrerlo
    ├── visualizador/        <- 2. figuras, colocación, flechas, rótulos
    ├── app/                 <- 3. la página, en Angular, con su propio package.json
    └── escaner/             <- 4. en Python: núcleo, adaptadores/angular, adaptadores/spring y capturas
skills/global/               <- aquí va el skill que escribe vistas.json
```

`visualizador/` y `app/` dependen de `grafo/`, y `app/`, además, de `visualizador/`. `escaner/` solo comparte con ellas el formato del JSON, que está escrito en [su anexo](diseno/1-grafo-json.md).

| Para | Hace falta |
|---|---|
| Usarlo | Python 3.8 o posterior, sin instalar nada, y git. La página ya está compilada, y el escáner mete los datos en ella |
| Hacer capturas | Además, Playwright para Python y la aplicación arrancada. Es opcional |
| Abrir el resultado | Un navegador |
| Desarrollar la página | Node 24, TypeScript, Angular y Playwright. Dentro del HTML van, de terceros, Angular, Angular Material, Shiki y `diff` |

Se compila y se prueba con el `justfile` de la raíz: sus recetas son las mismas, y hay que ampliar los scripts de `setup`, `build`, `test-offline-fast` y `test-offline-slow`.

### El proyecto de prueba

Para probar hace falta un proyecto con una rama que comparar: `/home/logongas/Documentos/desarrollo/proyecto-daw/issue_23_anadir_mantenimiento_territorios_banco`. Es la «rama 23» de la que habla este diseño. De ahí salen el diff y los datos, y solo se lee: no es donde se desarrolla human-code. Sigue cambiando, así que los números de este diseño se comprueban contra la foto que lleva el prototipo ([pruebas del escáner](diseno/4-escaner.md#pruebas)).

### Referencias

**Lo primero, abrir [`prototipo.html`](diseno/referencias/prototipo.html)** en el navegador: es la última versión del prototipo, con los datos reales de la rama 23, y funciona sin red ni nada arrancado. Enseña el comportamiento que se quiere, salvo lo que dice la lista de abajo.

Los scripts son pruebas, no código para copiar tal cual: llevan rutas de `/tmp` y de esta rama escritas dentro, y esas carpetas ya no existirán. No sirven para volver a generar el prototipo sin adaptarlos.

**El prototipo y sus capturas no están al día en esto; mandan las decisiones:**

- Las figuras: salen cubos para los ficheros y bloques gruesos para las carpetas, y la altura es lineal.
- La disposición entera de la app: manda la de [su anexo](diseno/3-app.md#la-pantalla).
- La barra de filtros de arriba y el botón «Solo carpetas» sobran; faltan (◎) y (✕) en cada carpeta, y el filtro para una sola.
- Falta «Comparar con…», y al abrir se ven flechas.
- Compara con `HEAD`, no con el punto en que salió la rama.
- Pinta al revés, como dependencia, la flecha de `ComprobadorUsuario` (`shared` y `trabajador`, en el back).

| En `diseno/referencias/` | Para qué mirarlo |
|---|---|
| `prototipo.html` | El prototipo, para pincharlo (4 MB) |
| `capturas-prototipo/` | Once capturas suyas: la entrada, las tres vistas de arquitectura, un recorrido, una pantalla, todo cerrado (la maraña que hay que evitar), centrado en `api`, tirar del hilo, el código y el diff |
| `capturas-ejemplo/` | Las ocho pantallas del proyecto de prueba que usa el mapa, a 1280x800. Sirven de datos de prueba |
| `app-pantalla.png`, `app-codigo.png` | **La app que se quiere ahora**: la pantalla y el diálogo de código, aprobados por la persona |
| `paginado-suelto.png` | El dibujo que la persona llamó «ver la arquitectura», con la comparación en gris |
| `diff-b.png` | El diff elegido. Le falta partir la línea de antes (líneas 43-50), que en el prototipo ya está |
| `colocar.mjs`, `orden.json`, `medir.mjs` | El algoritmo de colocación y el trazado de flechas, el orden que calculó para esta rama y cómo se midió |
| `pintar.cjs` | Cómo se metió la colocación en la página |
| `extraer.py` | El escáner de prueba |
| `diferencias.mjs`, `resaltar.mjs` | El diff por palabras y el coloreado con Shiki |
| `vistas-a-mano.py` | Las vistas, zonas y pasos escritos a mano, y sus comprobaciones |
| `plantilla.html` | La página sin datos: el motor del mapa y la app, mezclados |

## Decisiones

Las ha dicho o aceptado la persona. Lo que los anexos concretan más allá de esta lista (nombres de campos y funciones, reparto de la pantalla, órdenes del escáner…) se puede ajustar al construir.

1. **El centro de todo es el mapa isométrico de carpetas que se abren y se cierran.** Todo lo demás son vistas de ese mapa.
2. **La arquitectura se cuenta con un ejemplo real, no en abstracto.** Una vista elige qué enseñar del mapa para entender algo, con etiquetas numeradas, y se ve por qué carpetas y componentes pasa el flujo.
3. **Pocas vistas de arquitectura.** Si hay muchas, vuelve el problema del principio.
4. **Color = estado** (nuevo, cambiado, receta repetida, sin cambios) y **altura = cuánto ha cambiado**.
5. **Un fichero es un edificio**: base cuadrada, siempre alto, como mínimo el triple que una carpeta aunque no haya cambiado, y más alto cuanto más cambia, **en escala logarítmica**, para que no se tapen unos a otros.
6. **Una carpeta es una superficie poco elevada**, siempre de la misma altura. Su forma, cuadrada o rectangular, es la que mejor le venga al algoritmo para evitar cruces de flechas.
7. **Un componente de Angular** (ts, html y scss) **es un solo edificio**, y sus ficheros se ven por separado al entrar en el código. **En Java, una interfaz y sus implementaciones son también un solo edificio**, con sus ficheros en pestañas; un filtro deja verlas por separado. Los demás, uno por fichero.
8. **Cada carpeta lleva (−) para cerrarla**, (◎) para centrarse en ella y (✕) para esconderla. Cerrada, sus flechas se juntan en una.
9. **Los filtros están siempre a la vista, en paneles a la derecha**: estado, versión, flechas, altura, implementaciones y carpetas ocultas. Sustituye a «la leyenda es el filtro», con la app nueva.
10. **Una barra de estado dice qué se está viendo**: cuántos ficheros, cuánta altura y cuántas carpetas abiertas y ocultas. Sustituye a la frase con trozos que se quitaban.
11. **El back puede verse como una sola cosa**, cerrándolo.
12. **Se puede seguir una acción** de la pantalla a la base de datos, pasando de front a back.
13. **Cada captura está unida a su componente** y es otra forma de empezar a navegar.
14. **Antes / Después**: el mapa de antes de la rama y el de ahora, en el mismo sitio.
15. **Tirar del hilo**: al pulsar una pieza se ve quién la usa y a qué pantallas llega.
16. **Se llega hasta el código**, resaltado con Shiki.
17. **El diff es «línea sobre línea»**: la línea de antes pegada encima de la de ahora, lo igual apagado y solo la palabra distinta encendida.
18. **La colocación la hace un algoritmo**, y el orden se calcula **una sola vez por rama**, para que nada cambie de sitio: cada cosa cerca de lo que usa y las capas en su orden (controlador, caso de uso, servicio, repositorio), para no cruzar flechas.
19. **El esquema es genérico** y sirve igual para front y para back.
20. **El trabajo se divide en las cuatro piezas** de este diseño.
21. **Las vistas las elige la IA con un skill aparte**, que escribe `vistas.json`; el escáner lo valida. Como máximo 4 vistas de arquitectura por rama.
22. **Se llama human-code y vive en `human-code/`**, en la raíz de agent-kit. No depende de ningún proyecto.
23. **La rama se compara con el punto en el que salió de la principal** (`git merge-base`), y cuenta lo que aún no está en git.
24. **El resultado es un HTML suelto por rama**, que se abre sin nada arrancado.
25. **El escáner, en Python**, como los demás scripts del kit, para que usarlo no necesite el compilador de TypeScript. El visualizador, en TypeScript sin framework y en SVG. **La app, en Angular y Angular Material**. La página va ya compilada en git.
26. **Las capturas las hace un script de Playwright** con una lista de pantallas, y al capturar apunta qué rectángulo ocupa cada componente.
27. **El mapa se abre sin flechas.** Salen las de un nodo al pasar por él o seleccionarlo y, en una vista, las del flujo.
28. **«Comparar con…»** enciende en gris, sobre la vista, el camino normal (en la del paginado, el de provincia).
29. **No se filtra por tipo** (página, servicio, dao…): las carpetas ya separan casi todos y se pueden esconder.
30. **Valores de partida**, ajustables con otra rama: receta desde 0,80 de parecido, carpeta de 0,3 de alto y la fórmula de altura del visualizador.
31. **Borrados**: un estado `borrado` que solo se ve en «Antes»; en «Después», un contador en su carpeta. **Renombrados**: el mismo nodo.
32. **Un fichero de receta se puede comparar con su hermano**, con el mismo diff y sin contar los cambios de nombre. Hace comprobable un «igual, salvo esto».

**Candidatas a ADR**: la 4, la 9, la 17, la 18 y la 25, en un `ADR.md` propio de `human-code` en la wiki.

## Dudas pendientes

La primera versión de la app [deja fuera](diseno/3-app.md#fuera-de-alcance) las decisiones 13 (capturas), 15 (tirar del hilo), 28 («Comparar con…») y 32 (comparar con el hermano). Las dos que había antes están resueltas:

- **Si la colocación aguanta con las figuras nuevas**: sí, [está medido](#lo-primero-volver-a-medir).
- **Dónde se calcula el orden**: en la página, al abrirse, con un algoritmo propio que tarda unos 7 ms. No hay ELK ni `orden.json`.

Lo que se ha decidido al concretar el diseño, con su motivo, está en [registro.md](notas/registro.md). Lo que nadie ha probado todavía es la unión de la app con el visualizador.

## Descartado

- **Diagrama C4 o de alto nivel**: ese nivel la persona ya lo tiene en la cabeza.
- **Dibujar la arquitectura en abstracto, o en dibujos aparte del mapa**: se pierde por qué carpetas pasa.
- **Página de paradas con capturas y cables** (el intento anterior): no enseña las carpetas.
- **Diff con la palabra de antes encima, con nota al margen o como lista de cambios**: se eligió línea sobre línea.
- **Diff animado o en dos columnas separadas**: obligan a recordar o a ir y volver con la vista.
- **Carpetas cuadradas solo con un número de elementos cuadrado perfecto** (1, 4, 9, 16): la forma es irrelevante, y chocaba con poner las capas en fila. `back/territorio` tiene 4 carpetas y habría salido de 2×2.
- **Altura proporcional a las líneas, con un tope de 200**: los edificios altos tapaban a los de detrás; con el logaritmo no hace falta tope.
- **App servida**: complica tener un HTML suelto que se abra solo. Hacerla en Angular también se descartó por eso, pero está comprobado que cabe en un HTML suelto y es lo que se hace.
- **Comparar con `HEAD`**: con la rama commiteada, el diff sale vacío.
- **Filtrar por tipo en la leyenda**: ya no hay una figura por tipo, y las carpetas hacen ese papel.
- **Figuras de hojas, hexágonos o archivadores**: sustituidas por edificios y superficies.
- **Filtrar pulsando la leyenda**: los filtros tienen sus paneles.

## Fuera de alcance

- Más prototipos: lo siguiente es construirlo.
- Un repositorio propio para human-code.

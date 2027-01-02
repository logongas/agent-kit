# Objetivo de human-code: lo que hay que saber antes de planificar, programar o comprobar

Complementa al diseño, no lo sustituye: [diseno.md](../diseno.md) y sus anexos [1. JSON](../diseno/1-grafo-json.md), [2. visualizador](../diseno/2-visualizador.md), [3. app](../diseno/3-app.md) y [4. escáner](../diseno/4-escaner.md). Reglas de trabajo: [encargo.md](encargo.md).

Abreviaturas: `P:n` = línea n de `diseno/referencias/plantilla.html`; `C:n` = `colocar.mjs`; `E:n` = `extraer.py`; `V:n` = `vistas-a-mano.py`; `D:n` = `diferencias.mjs`; `M:n` = `medir.mjs`. Lo marcado **(medido)** se ha comprobado ejecutando el prototipo o leyendo sus datos.

## 1. Qué se quiere

**Para quién.** Una persona que revisa una rama que ha hecho un agente. El diff plano da el mismo peso a 457 ficheros; ella piensa en carpetas, componentes y pantallas. Quiere abrir un HTML suelto y, entrando poco a poco, entender qué ha cambiado y cómo está construido, hasta la palabra distinta.

**Dos principios para desempatar cualquier duda:**
1. Casi todo es receta repetida: lo que se sale de ella tiene que saltar a la vista (por **color**, no por altura).
2. La persona no retiene lo que acaba de leer: lo que se compara se ve a la vez, y nada que altere lo que se ve puede estar escondido (de ahí la frase «Viendo: …»).

**Lo que no se toca** (las 32 [Decisiones](../diseno.md#decisiones); aquí, las que más fácil es incumplir):

- Un solo mapa isométrico; todo lo demás son vistas de él. Las vistas son **datos**: ningún código propio de una vista.
- Color = estado. Altura = cuánto cambia, logarítmica. Fichero = edificio 1×1, siempre al menos el triple de alto que una carpeta. Carpeta = superficie de 0,3, de color neutro.
- Componente de Angular = un edificio. En Java, cada fichero es un edificio.
- **Se abre sin flechas.** Salen al pasar o seleccionar y, en una vista, las del flujo.
- La leyenda es el filtro. Sin barra de filtros y sin filtrar por tipo. Filtro propio para una carpeta. Buscar no esconde.
- (−)/(+), (◎) y (✕) en cada carpeta. Cerrar junta; esconder quita.
- El orden se calcula una vez; nada cambia de lado al abrir, cerrar, filtrar o pasar a Antes.
- Dependencia y ejecución son dos lecturas que no se mezclan nunca en la misma flecha.
- El visualizador no cambia nada por su cuenta: avisa, y la app manda el estado completo.
- Diff «línea sobre línea». Base = `git merge-base`, contando lo que no está en git.
- Resultado: un HTML suelto, sin red ni servidor. Para usarlo, solo Python.
- Como máximo 4 vistas de arquitectura. Las elige el skill; el escáner las valida.
- El código, sin nada de ningún proyecto: lo del proyecto va en `human-code.config.json`.

## 2. Lo que hay que conservar del prototipo

Referencia visual: `capturas-prototipo/` a 1600×900. Es un tema oscuro único, azul marino, con naranja como acento.

### Colores

| Uso | Valor | Dónde |
|---|---|---|
| Fondo de la página y del mapa | `#1a2b3e`; texto `#eef4fa` | P:2 |
| Cabecera y paneles | `#22364b`, radio 10 | P:4, P:12 |
| Banda de la frase | `#182838`; cada trozo `#2a435c`, su × `#ffb9c9` | P:10 |
| Borde de botones y líneas | `#47698c`; separadores `#3a536d`; al pasar `#2f4b67` | P:6, P:13 |
| Texto secundario | `#b7c9db`, `#8fa9c3`; enlaces y migas `#8fb7dc` | P:13-14, P:5 |
| Acento (botón principal, elemento activo) | `#f99b1c` con texto `#101a25` en negrita | P:7, P:15, P:20 |
| Números dentro de un texto | `#ffd48d` | P:14 |
| Estados | nuevo `#f99b1c`, cambiado `#5bb8f5`, receta `#7d92aa`, igual `#3a5068`; el diseño añade borrado `#ff8fa8` | E:134 |
| Carpetas abiertas, por profundidad | `#1d3247 #234059 #2b4d6c #345b7e #3c678e`, borde `#47698c` | P:112 |
| Carpeta cerrada | `#4d7fae` con recuadro interior `#cfe3f7` | P:107, P:123 |
| Nombre escrito en el suelo | `#eaf4ff` con contorno `#1f3d57` | P:117, P:141 |
| Flecha normal / http / ciclo | `#a9c4de` / `#7fe0c3` / `#ff6f91` | P:137 |
| Flecha de paso / paso actual / seleccionado | `#f4f8fc` / `#ff3d78` / `#ffe27a` | P:137 |
| Número de paso y zona de la captura | `#e0245e`, texto blanco | P:16, P:18, P:151 |
| Seleccionado o centrado | contorno blanco 2,5; carpeta centrada, `#ffe27a` | P:115, P:121 |
| Fondo de código | `#101c28`; marca en un fragmento `#5a3d10`/`#ffd48d`; línea marcada `#4a3513` con borde naranja | P:14, P:27 |

### Proyección y figuras (P:104-127)

- Con `(x, y)` en el suelo, `z` hacia arriba y `cam = {S, X, Y}`: `px = X + (x − y)·0,866·S`, `py = Y + (x + y)·0,5·S − z·S`.
- Se pintan tres caras: la frontal izquierda (`y = y + h`) a 0,78 del color, la derecha (`x = x + w`) a 0,55 y la tapa al 100 % (`osc`, P:102 y P:122). Borde fino `#0e1a27` de 0,7.
- Orden de pintado: primero las carpetas abiertas por profundidad (P:111); después, los bloques por `x + y + (w + h)/2` (P:120). Con edificios altos este orden sigue valiendo, porque las bases no se solapan.
- El texto del suelo usa `matrix(.866 .5 -.866 .5 px py)`, en la esquina inferior izquierda de la carpeta, tamaño `min(0,58, lo que quepa)·S`. Por debajo de 9 px pasa a ser un rótulo normal (P:116-118).
- La cámara encaja lo visible en la zona libre, con `S` máximo 46 (P:104-106). Arrastrar desplaza y la rueda acerca hacia el cursor, entre 8 y 110 (P:232-233): **hay que conservarlo**, aunque el diseño no lo nombra.
- Animación: posiciones, tamaños y cámara a la vez, con `k²(3 − 2k)` (P:225-227); lo que aparece crece desde el centro de su carpeta. Duraba 550 ms; el diseño pide unos 250.

### Flechas y rótulos

- Trazado por cuadrícula con esquinas redondeadas de 9 px (`redondo` en `pintar.cjs:13`; el número va en el tramo más largo, `largo`, línea 12). Grosor 2,6 a 5 según cuántas junta; 4 en un paso y 6 en el actual (P:137).
- **`plantilla.html` no lleva el trazado**: pinta rectas y curvas (P:130-137). El de `prototipo.html` es la plantilla más lo que mete `pintar.cjs`.
- Número de relaciones en una píldora `#14212f` con el borde del color de la flecha; `HTTP 3` en verde (P:140, P:150). Trazos `7 5` si pasa por algo escondido (P:138).
- Rótulo: 22 px de alto, radio 5, fondo del color del estado, letra 13 px 600. El número del paso va dentro, a la izquierda, en rojo (P:151-152). Varios pasos a la misma pieza: `1 · 4`; seguidos: `3–8` (P:87), que es lo que sale al cerrar `back` en una vista **(medido)**.
- Colocación de rótulos (P:146-149): se prueban posiciones de cerca a lejos, sin pisar lo ya puesto, y se une con una línea si se separa más de 9 px. Pasos y seleccionado nunca se pierden.
- Lo que no tiene que ver se atenúa: 0,15 una pieza y 0,4 una carpeta cerrada (P:108).
- En «Antes», lo que aún no existía deja el hueco con el contorno a trazos en el suelo (P:113). Es lo que hace ver que «está en el mismo sitio».

### Pantalla y tipografía

- Letra `Inter, "Noto Sans", sans-serif`, 16 px; código `"JetBrains Mono", "DejaVu Sans Mono", monospace`, 13 px/20 (diff, 24 por línea) (P:2, P:27, P:29). En esta máquina no están ni Inter ni JetBrains Mono: lo que se ve en las capturas es Noto Sans y DejaVu. **No se incrustan fuentes.**
- Cabecera de 50 px: migas a la izquierda; leyenda y Antes/Después a la derecha. Debajo, la frase (36 px) con «Ver todo» a la derecha. La banda de 40 px de filtros (`#fil`, P:8) desaparece.
- Izquierda, 236 px: Arquitectura (con «ejemplo: municipio» en pequeño), Recorridos y Pantallas, estas en dos columnas de miniaturas de 63 px de alto. Abajo, la leyenda de alturas.
- Derecha: 352 px con «Qué mirar», pieza o carpeta; 420 px cuando hay captura, con ella arriba (P:17, P:201-202).
- Al ver código: el mapa se queda a la izquierda (unos 580×330) con solo el rótulo de la pieza, el panel debajo y el código a la derecha (976 px) (P:24, P:106, P:202).
- **El prototipo es fijo de 1600×900 y no se adapta.** La página nueva tiene que hacerlo: rejilla CSS, y el mapa ocupa lo que quede.

### Comportamiento (probado pinchando)

- Miniaturas con el hilo puesto: borde amarillo en las pantallas a las que llega y las demás al 30 % (P:21, P:216).
- Panel de una pieza: `+59 −32 líneas. Lo usan 4 y 12 a través de ellos. Usa 3. Llega a 5 de las 8 pantallas.` y los selectores Lo que usa / Quién lo usa / Ambos y Un paso / Todos (P:182-184, P:207-209).
- Vista: captura con zonas, lista de pasos, notas «Igual en / Salvo» y «Paso a paso →». Con un paso elegido, sus líneas con la marca y los botones ← Atrás, Siguiente →, Ver el código y Todos (P:204-206). Siguiente **también funciona dentro del código** y cambia de fichero **(medido)**.
- Al tocar una vista: «Has cambiado esta vista» + «Dejarla como estaba» (P:200).
- Escape sale de uno en uno: código → selección → centrado → paso → vista (P:234). Flechas izquierda y derecha: pasos.
- Pulsar: carpeta cerrada la abre; pieza la selecciona; otra vez, su código (P:229-231).
- Seleccionar algo dentro de una carpeta cerrada abre lo necesario (P:224).
- Pestañas de código: nombre corto (`ts`, `html`, `service.ts`), un punto con el color de su estado, y los tests aparte, a la derecha (P:157-158, P:172).

### El diff (P:161-169, estilos P:29-32)

- Columnas: borde de 5 px, número de 54, signo de 26 y código. `+` azul sobre `#1d4660`; `−` con borde de puntos `#ff8fa8`, fondo rayado a 135° y tachado; pareja sobre `#213850`, con la fila `antes` arriba (borde de puntos) y la nueva con `~` y borde naranja.
- Palabra nueva: fondo `#7a4b08`, subrayado naranja, blanca y en negrita. Palabra de antes: `#5b2f43`, `#ffd3dd`, tachada. Lo igual, opacidad 0,55. Si solo se ha quitado algo, un cursor rosa fino marca el sitio.
- «Antes era una sola línea; ahora son 8» sobre la pareja partida. Plegado: `▸ 40 líneas iguales`, con raya discontinua y «(3 solo con otro sangrado)» si toca.
- Referencia exacta: `capturas-prototipo/11-diff-fichero-cambiado.png`, no `diff-b.png`, que no parte la línea de antes (43-50).

## 3. Lo que está mal o desfasado y qué lo sustituye

| Prototipo | Ahora |
|---|---|
| Altura `0,12 + min(líneas, 200)/80` (P:45); un fichero sin cambios es casi plano | `0,9 + 0,5·log₁₀(1 + líneas)` |
| Bloque de 1,1; carpeta cerrada gruesa (0,6) y azul | Edificio de 1×1; superficie de 0,3, neutra |
| El tamaño de la carpeta cerrada es 1,9 (C:70) | Libre. Tiene que caber su rótulo y distinguirse de un edificio |
| Flechas al abrir; «sin flechas de util ni app» y `auxiliares` (P:97, P:199) | Ninguna al abrir; `auxiliares` desaparece |
| Banda de filtros, tipo, «Solo carpetas» (P:36, P:237-239) | Leyenda, filtro por carpeta y buscador en la cabecera |
| La leyenda **selecciona** («solo nuevo») | La leyenda **quita** el estado que se pulsa |
| Buscar esconde lo demás («135 escondidos») | Buscar propone, abre, selecciona y encuadra |
| Al empezar, todo `front` abierto y `back` cerrado (P:68) | Las raíces abiertas y lo demás cerrado |
| «Antes» saca de la vista (P:223) | Se queda en la vista, avisa y atenúa |
| `HEAD` (E:9-14); texto «Versión de antes (HEAD)» (P:173) | `merge-base` |
| `implementa` guardado de interfaz a clase (E:96) | `de` clase, `a` interfaz, `flujo: "inverso"` |
| «Llega a N pantallas» | «Puede afectar a N pantallas» |
| `filas` a mano (E:136, V:54) y `colocar`/`medir` de P:47-61 | El orden calculado y `colocar.mjs`. Ese código de la plantilla no se usa |
| Código ya coloreado, dos veces: 3,7 de los 4 MB **(medido)** | Texto plano en el JSON; se colorea al abrir |
| `D.codigo`: fragmento fijo por pieza (V:11) | `codigo` en pasos y avisos |
| Números en las zonas de una vista sin pasos (P:86) | Letras siempre; los números son de los pasos |
| (−) montados unos sobre otros con carpetas anidadas (`capturas-prototipo/02`) | Evitar que se pisen: si no caben, separarlos por el borde |

## 4. Los scripts de referencia

**`colocar.mjs`** (lo más aprovechable; se pasa a TypeScript casi tal cual).
- `ordenar` (C:18): un grafo por carpeta, ELK `layered`, `randomSeed 1`, `thoroughness 40`, 4 por columna, 4 pasadas de `afina` (C:51). `colocar` (C:68): sin ELK y síncrona. `rutas` (C:110): Dijkstra en cuadrícula.
- Constantes: `HUECO` por profundidad (C:6); celda 0,2 y margen 2 (C:111); pisar un bloque ajeno +6, girar 0,9, cruzar 1,6, ir encima de otra 1,2, suelo tapado +1,6 (C:118-140).
- **Trampas**: `alto` se recorta a 1,6 (C:118) y a 1 en la punta (C:146): con edificios de hasta 2,86 hay que quitarlo. `V4__territorio` y los de al lado son el caso de prueba. El tamaño 1,1 está escrito en C:70. La carpeta cerrada se trata como un bloque alto, y ahora es suelo: su altura es 0,3. Si no hay `orden[c]` para una carpeta, pone todo en una columna (C:74) sin avisar.
- `afina` llama a `colocar` muchísimas veces: es donde se van los 2,5 s. Bloquea la página: hace falta un «Calculando…» pintado antes.

**`medir.mjs`**: compara colocaciones. Los pesos (M:4): implementa 3, abre 2, datos y *mappers* 0,1, resto 1. El diseño solo dice «`flujo: "no"` pesa 0,1», y los *mappers* no lo son: hay que medirlo con y sin ellos. Métricas: cruces, pisadas, largo y parejas que cambian de lado (M:22-30). Lee `orig/modelo.json` y `casos.json`, **que no están**: el modelo se saca del prototipo (abajo), y los tres casos se rehacen (cerrado: abiertas `front` y `back`; paginado: la vista 0; api: `front`, `back` y `front/api`). No mide rótulos tapados ni usa la altura en «pisadas»: hay que añadirlo.

**`orden.json`**: el resultado, con los `id` del prototipo. Sirve para comparar, no como dato.

**`extraer.py`**: el escáner de prueba. Buenas las expresiones regulares de imports (E:77), HTTP (E:65-67 y E:80-86), tablas (E:71, E:99) y `implements` (E:89), y la comparación con `difflib` sin `autojunk` (E:112).
- **Trampas**: las entidades están a mano (E:104), e incluyen `trabajador`; las rutas del proyecto (E:4) y los casos `features/territorio` (E:17-23); `git show` de uno en uno (E:10): mejor `git cat-file --batch`; `split()` rompe nombres con espacios: usar `-z`; `open()` sin `encoding`; `--no-renames` (E:12).
- En HTTP, `m[1].split(',')` y la búsqueda hacia atrás del último `http.x`/`httpResource` funcionan solo porque todo pasa por `apiUrl(...)`.

**`diferencias.mjs`**: el diff ya probado. Se pasa a TypeScript: `hunk` empareja con programación dinámica (D:10), `sim` con mínimo 0,5 (D:8, D:12), `partes` hace las palabras (D:21). Conservar su **comprobación**: con las filas se reconstruyen las dos versiones (D:40-41), convertida en test. Dependía del paquete `diff`. Trampa: `hunk` es recursiva y cúbica: un tramo de miles de líneas hunde la página; hace falta un límite, a partir del cual se enseña borrado y nuevo sin emparejar.

**`resaltar.mjs`**: Shiki con tema `night-owl`, cambiando `#637777` por `#8ea4b3` porque los comentarios no se leían. Usa 6 lenguajes: los 5 del diseño y `properties`.

**`vistas-a-mano.py`**: las vistas, pasos, zonas y avisos de la rama 23. **Es la fuente del `grafo.json` de ejemplo y del `vistas.json` de prueba.** Zonas `[x, y, ancho, alto, nodo, rótulo, texto del botón]` a 1280×800 (V:21-28); con séptimo valor es `abre`; con sexto, `fuera`. Comprobaciones que hay que llevar a `validar`: V:38-48 y V:64-75. Su `hay(x,y) or hay(y,x)` (V:69) es lo que permitía saltos al revés: ahora hace falta `vuelta`.

**`pintar.cjs`**: solo interesa por `redondo` y `largo`.

**Sacar los datos del prototipo.** `prototipo.html` lleva `const D={…};`: `json.JSONDecoder().raw_decode` desde ahí da `nodos`, `rel`, `rel0`, `vistas`, `img`, `src`, `dif`… Es la forma más rápida de tener datos reales. El texto de un fichero es juntar uno de cada tres valores de `src.f[ruta].a` (`.h` es el de antes; `1` si es igual).

## 5. Datos reales del proyecto de prueba

Ruta en [encargo.md](encargo.md). **Solo lectura.**

- Rama `issue_23_anadir_mantenimiento_territorios_banco`; la principal es `master` (`origin/HEAD → origin/master`; no hay `develop`). `merge-base` = `HEAD` = `db5431386a86da86e6bcf7f9c6594372ff24292b`: **la rama no tiene commits propios**.
- 457 ficheros cambiados: 148 modificados y 309 sin seguir. Ningún borrado ni renombrado.
- **Solo 173 de los 457 salen en el mapa.** Fuera quedan 284: `agents_wiki` y `agents_plans`, 85 de `banco/front/e2e`, 3 `.scss` de `banco/front/src/styles` y el test auxiliar `RepositoriosFalsos.java`.
- Raíces: `banco/front/src/app` y `banco/back/src/main` (`java/com/fpmislata/banco` y `resources/db/migration`). Los tests del back, en `banco/back/src/test`, **fuera** de esa raíz.
- Mapa: 156 piezas (84 existían antes), 46 carpetas, 399 relaciones (184 antes, todas siguen): 361 usa, 19 implementa, 10 abre, 5 http y 4 tabla. 24 peticiones HTTP (comunidad 5, municipio 6, provincia 5, sesión 3, trabajador 5).
- Estados: 25 nuevas, 20 cambiadas, 47 receta y 64 iguales. Front, 58 piezas; back, 98.
- Ficheros: 235 en piezas y 64 tests. 43 con diff.
- Texto de los ficheros de código: 1,39 MB (0,19 MB con zlib). **`V4__territorio.sql` son 767 KB y 8.381 líneas: más de la mitad.** Abrirlo en el prototipo tarda 0,7 s ya coloreado **(medido)**.
- Las siguientes en líneas: `provincia-detalle` 186, `comunidad-autonoma-detalle` 175, `municipio-detalle` 156, `MunicipioDaoImpl` 129.
- Capturas: 8, de 1280×800, 0,75 MB en base64.
- El proyecto **ha seguido cambiando** desde el prototipo: 4 tests son distintos. Las piezas no; aun así, los números se comprueban contra una foto fija (el ejemplo), no contra la carpeta viva.
- Front: imports siempre relativos, sin alias; ningún `import type`. Ejemplo de relaciones en los dos sentidos: `provincia-detalle` abre `municipio-detalle`, y `municipio-formulario` usa `provincia-selector`.
- Para arrancar la app y capturar hacen falta base de datos, back, front y una sesión iniciada. El guion que hizo las 8 capturas está en su `target/arquitectura/herramientas/capturar.cjs` (fuera de git).
- En esta máquina: Python 3.12 **sin el módulo `playwright`**, Node 24, pnpm y Chromium en `~/.cache/ms-playwright`.

## 6. Huecos y contradicciones, con recomendación

Son propuestas: quien decida, lo apunta en [registro.md](registro.md).

**Contrato (JSON y `EstadoMapa`)**

1. **Lo que el mapa no enseña no tiene sitio en el JSON.** El anexo 4 exige que salga en la página, pero `avisos` es del skill. → Campo nuevo en la raíz, `fuera: [{ruta, motivo}]`, y un «284 ficheros cambiados fuera del mapa» siempre visible, desplegable y agrupado por carpeta. Es lo más importante: afecta al 62 % de la rama.
2. **`flechas: {lectura, de, a}` no puede decir «las que lo tocan»**: `de` y `a` se cumplen a la vez, y hace falta «sale de X **o** llega a X». Tampoco «y las de lo que se alcanza». → `flechas: {lectura, grupos: [{de, a}]}`: se pinta la que cumpla alguno.
3. **Faltan cosas en el estado de la app**: «Comparar con…» activado, el hilo (distinto de `centrado`, que cierra lo demás), la comparación con el hermano (`modo` solo tiene dos valores) y las líneas marcadas (`linea` es una sola, `codigo` es un tramo). → `comparar: boolean`, `hilo: boolean`, `modo: "hermano"` y `marcado: {desde, hasta, marca?}`.
4. **El nodo bajo el ratón no está en el estado**, y mandar `mostrar` en cada `pasar` recolocaría y animaría todo. → Estado efímero aparte, fuera de la URL; el visualizador no recoloca, no anima ni mueve la cámara si no han cambiado `version`, `abiertas`, `visibles` y `encuadre`.
5. **En una vista, `flechas` es `null`**, pero también «todo sigue vivo». → Al pasar o seleccionar dentro de una vista salen además las suyas, y los pasos se atenúan. Una pantalla no tiene pasos: se abre sin flechas.
6. **`validar` rechazaría las vistas del propio diseño**: prohíbe un visible dentro de una carpeta cerrada, pero «Padre e hijos» y «Listado y detalle» enseñan `back` cerrado a propósito, igual que las 8 pantallas **(medido)**. → Quitar esa regla; la flecha llega a la carpeta. Exigir solo que los extremos de los **pasos** de una vista de arquitectura no queden los dos en la misma carpeta cerrada.
7. **Pasos de vuelta**: con la definición nueva de salto válido, los 33 saltos escritos a mano valen salvo dos, que necesitan `vuelta: true`: el 4 de «Padre e hijos» y el 5 de «Listado y detalle» **(medido)**.
8. **`comparar` no existe en los datos viejos** ni lo comprueba `validar`. → Escribirlo para la del paginado (de `provincia-listado` a `ProvinciaDaoImpl`) y validar sus `visibles` y `flechas`. También falta validar el **máximo de 4 vistas de arquitectura**, `rotulos`, `pantalla` y los `nodos` de los avisos.
9. **La receta entre carpetas no hermanas**: `front/api/comunidad-autonoma` salía 0,90 con `trabajador`, que estaba en la lista a mano. Al deducir las entidades puede cambiar el hermano elegido. → Aceptarlo; lo que tiene que cuadrar son los **estados**, no los decimales.

**Escáner**

10. **`agrupar` mezcla dos cosas y es global.** `features` y `shared` se pegan al nombre siguiente en el front; en el back, `shared` es una carpeta de verdad e `internal` se salta entera. Además, `paginas`, `dialogos` y `componentes` desaparecen, y `com/fpmislata/banco` también. → Por raíz: `agrupar` (se une al nombre) y `omitir` (se salta). Y una cadena de carpetas con una sola hija se pliega.
11. **Los tests del back están fuera de la raíz.** → `raices[].tests`, opcional.
12. **`resources/db/migration`** tiene que dar `back/db`. → Permitir varias `raices` que cuelguen del mismo nodo, o un `nombres: {ruta: nombre}`.
13. **Cuál es la rama principal** no se dice. → `--base`; si no, `ramaPrincipal` en la configuración; si no, `origin/HEAD`; si no, `main`, `master` o `develop`. Si no hay ninguna, error claro.
14. **Renombrados con ficheros sin seguir**: `git diff` no los ve, y `git add -N` escribe en el repositorio. → Sacar las dos versiones a una carpeta temporal y usar `git diff --no-index -M --numstat`, o calcular el parecido en Python entre borrados y nuevos.
15. **La rama 23 no prueba** borrados, renombrados, commits propios ni «Antes» con piezas perdidas. → Un repositorio pequeño de mentira, creado por los tests en una carpeta temporal.
16. **`.properties`**: el prototipo cuenta `application.properties` entre las 156 piezas, pero ni el adaptador ni la lista de lenguajes lo nombran. → Reconocerlo; si no, salen 155. `package-info.java` no es pieza.
17. **`flujo: "no"` en Angular**: no hay ningún `import type`, así que hay que mirar qué se importa. → Primera versión: es de tipo si todo lo importado viene de un `.model.ts` o se declara en el destino como `interface` o `type`.
18. **`pasos` de `capturar`** no tienen forma definida, ni se dice cómo se entra con usuario y contraseña. → Lista de `{accion: ir|pulsar|escribir|esperar, …}`, un `entrada` común a todas, y los secretos por variable de entorno (`"${VARIABLE}"`), nunca en el fichero.
19. **Python**: el instalador del kit obliga a que valga en la 3.8 (`agents_wiki/instalador/ADR.md`). El `Protocol` del diseño usa `X | None`: hace falta `from __future__ import annotations`, y nada de `match`, `removeprefix` ni `tomllib`. Validar contra un JSON Schema no viene en la biblioteca estándar: las comprobaciones se escriben a mano.
20. **Playwright para Python no está instalado.** → Solo lo importa `capturar`, con un mensaje que diga cómo instalarlo. Para probarlo, un entorno virtual temporal. Mientras, valen `capturas-ejemplo/` y las zonas de V:21-28.

**Página**

21. **El SQL de 767 KB** con Shiki al abrir bloquearía la página. → Pintar solo las líneas que se ven (o por tandas) y no colorear por encima de un límite, diciéndolo.
22. **Shiki en un HTML suelto**: el motor por defecto es un `.wasm`. → Motor de expresiones regulares de JavaScript, con solo los lenguajes que se usan. Hay que medir su peso y el de ELK.
23. **Antes / Después «en el mismo sitio»**, pero `colocar` quita los huecos de lo que no se ve. → Colocar con lo visible en **las dos** versiones y pintar a trazos lo que aún no existía. Solo filtrar y esconder quitan huecos.
24. **Pulsar una carpeta**: en el prototipo, abre o centra; en el diseño hay que poder seleccionarla para su filtro. → Pulsar selecciona siempre y, si está cerrada, además la abre. Centrar, solo con (◎).
25. **Las flechas del teclado** mueven por el mapa (anexo 2) y pasan pasos (prototipo). → Por el mapa si el foco está en él; si no, pasos.
26. **Incrustar datos en el HTML**: escapar `</` y `<!--` en el JSON.

**Sitio en el kit**

27. **El árbol propuesto choca con el ADR-01** de `agents_wiki/comun/ADR.md`: en la raíz de cada herramienta solo va lo que se lanza, y el código, en `lib/`. → `human-code/human-code.sh` (más `.cmd` y `README.md`) y `human-code/lib/{grafo,visualizador,app,escaner,plantilla.html}`.
28. **La plantilla compilada está en git**: puede quedarse vieja. → Una orden que la compile y un test que avise si no coincide con el código. human-markdown lo hace con un hook; no hay que copiarlo.
29. **Recetas**: `scripts/setup.sh`, `build.sh` y `test-offline-*.sh` solo conocen human-markdown y los tests de Python: se amplían. El contrato del `justfile` no cambia.

## 7. Lista de aceptación

Entre paréntesis, la pieza en la que se empieza a comprobar. Al final se repasan todas con el HTML de la rama 23.

**Grafo (1)**
1. El ejemplo cumple el esquema y todas sus referencias apuntan a algo que existe.
2. Tiene 156 piezas, 46 carpetas, 5 vistas con pasos y 8 pantallas. Los estados suman 25, 20, 47 y 64.
3. `TrabajadorModuleImpl → ComprobadorUsuario` es `implementa` e `inverso`. En la lectura de dependencia no hay ninguna flecha de `shared` a `trabajador`.

**Mapa (2)**
4. Las medidas de la colocación se han repetido con las figuras nuevas y no son peores que «ELK una vez y orden fijo», o se ha ajustado y apuntado.
5. Al abrir se ven `front` y `back` abiertas, lo demás cerrado y **ninguna flecha**.
6. Un fichero sin cambios mide el triple que una carpeta; `V4__territorio.sql` es el más alto y no tapa a los demás.
7. (+) y (−) abren y cierran; nada cambia de lado. Al cerrar, las flechas se juntan en una con su número.
8. Una carpeta cerrada dice cuántas de sus piezas han cambiado («territorio · 45 de 45»).
9. Al pasar por un nodo salen sus flechas y, al salir, desaparecen, sin que se mueva nada.
10. Los pasos se ven numerados y ningún rótulo tapa el número de otro.
11. Una flecha que pasa por algo escondido va a trazos.
12. Se puede arrastrar, acercar y recorrer con el teclado. El color no es la única señal.

**Página (3)**
13. El HTML se abre con `file://`, sin red y sin errores en la consola.
14. «Listado por páginas» se sigue del filtro al SQL, pasando de front a back, con su captura, sus 9 pasos y sus notas.
15. «Paso a paso» enseña las líneas de cada paso, con la marca encendida, y se puede seguir dentro del código.
16. «Comparar con…» enciende en gris el camino de provincia sin quitar el de municipio.
17. Las 8 pantallas llevan a su componente. Pulsar una zona lo selecciona, pasar por ella lo enciende en el mapa y al revés; una que abre ofrece ir a su pantalla.
18. Pulsar un estado de la leyenda lo quita; con una carpeta seleccionada, solo dentro de ella.
19. (◎) en `api` deja unas pocas flechas entre carpetas. (✕) quita una carpeta y la frase lo dice.
20. La frase cuenta todo lo que se aparta del principio y cada × deshace lo suyo. «Ver todo» vuelve al principio.
21. Una vista tocada lo dice y se puede dejar como estaba.
22. El hilo de `tabla` dice a qué pantallas **puede afectar**: 5 de 8, y no «Un municipio» ni «Menú».
23. «Antes» enseña 84 piezas en el mismo sitio, sin las nuevas; dentro de una vista, avisa y no se sale.
24. Buscar «municipio» propone, no esconde, y al elegir abre lo necesario y lo encuadra.
25. El código sale coloreado, con una pestaña por fichero, tests aparte y ruta que se copia. El SQL grande no bloquea la página.
26. El diff de `trabajador-detalle.ts` es como `11-diff-fichero-cambiado.png`: parte la línea de antes, solo enciende lo distinto y pliega lo igual.
27. En una receta se puede comparar con su hermano sin que cuente el nombre de la entidad.
28. Atrás y los enlaces del navegador recuperan el estado. Escape sale de uno en uno.
29. Se lee bien a 1280×800 y a 1600×900.
30. Se ve cuántos ficheros cambiados no están en el mapa, y cuáles.

**Escáner y skill (4)**
31. Con solo Python y `--config`, el escáner genera el grafo de la rama 23 con los números del punto 2, 24 peticiones unidas y ninguna suelta, **sin escribir nada en el proyecto**.
32. Con la rama commiteada, el resultado es el mismo. Los borrados y renombrados salen bien en el repositorio de prueba.
33. `validar` rechaza, diciendo cuál y por qué, un salto que no existe, una marca que no está en sus líneas y una quinta vista de arquitectura; en ese caso no toca `grafo.json`.
34. `construir` da un HTML suelto, sin Node.
35. El skill hace el recorrido entero y deja vistas que pasan `validar`.
36. Si falta Playwright o la app no está arrancada, `capturar` lo dice; sin capturas, lo demás funciona.
37. Nada del código nombra el proyecto de prueba.

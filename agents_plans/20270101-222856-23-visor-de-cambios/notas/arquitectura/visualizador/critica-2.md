# Crítica de la propuesta 2 del visualizador

**Veredicto**: la base es buena (orden propio, módulos puros, `tapa` exacta) y no hay que rehacerla. Fallan requisitos concretos: «Antes» dentro de una vista, el orden que la alarma no vigila, flechas que se recolocan al pasar el ratón y los rótulos de carpeta con muchos nodos.

**Cómo he medido.** El prototipo de la propuesta se borró, así que he vuelto a escribir su orden y su `colocar` (límite de 1,3 por capa, alineación con todas las relaciones, `tapa` exacta) siguiendo el texto, sobre `colocar.mjs` y con los datos de `prototipo.html`. Sus números exactos no se pueden repetir; donde pongo «mi copia», vale la tendencia, no el decimal. Node 24, sin navegador: no he comprobado los tiempos de pintado ni la colocación de rótulos.

## Fallos graves

### 1. En «Antes», una vista se queda sin pasos

- **Requisito**: el anexo 3 pide que, al pasar a «Antes» dentro de una vista, se avise y **se atenúen** los pasos que aún no existían. Aceptación 23.
- **Propuesta** (apartado 3): lo que no existe en la versión elegida deja su contorno «sin rótulo ni flechas». El número del paso va en el rótulo, así que también desaparece.
- **Prueba** (medido): en las 5 vistas con pasos, los destinos que existían antes son **0 de 9, 0 de 4, 0 de 5, 0 de 9 y 0 de 9**. No se pierde algún paso: se pierden todos y queda un suelo con contornos.
- La API tampoco dice qué hace `pasos` con un nodo que no está en `version`.
- **Arreglo**: los extremos de `pasos` se pintan siempre. Si no existen en `version`, contorno a trazos con su rótulo y su número atenuados, y la flecha atenuada. La regla la aplica `flechas.ts` y no hace falta ningún campo nuevo. Test: la vista 0 en «Antes» conserva sus 9 números.

### 2. Se elige el orden que cambia parejas de lado, y la alarma no lo vigila

- **Requisito**: decisión 18 y aceptación 7, «nada cambia de lado». La referencia da 0.
- **Propuesta**: su tabla da **2 de 491** al orden elegido y **0** a otra fila suya (`implementa` y `abre` con peso 1), con los mismos cruces. Elige la primera por el largo (44 contra 63 en el paginado) y no dice que va contra una Decisión.
- Los límites del test de `medir.ts` son cruces, flechas sobre edificios, largo y rótulos solapados: **falta justo «parejas que cambian de lado»**. Podría empeorar sin que nada avise.
- **Seis casos sin filtros son pocos** (mi copia): en los seis salen 0 con los dos pesos, pero en 150 estados al azar (carpetas abiertas y estados de la leyenda quitados) cambia alguna pareja en **16 de 148** cambios seguidos con sus pesos y en 19 con peso 1. Con `orden.json` de ELK, también en 19: el fallo viene de la alineación, no del orden. Abrir **una sola** carpeta casi nunca lo provoca: 1 de 1.281.
- La propuesta dice que el orden es fijo «dentro de una capa y entre capas», y es verdad en `x`. Lo que se invierte es la altura entre nodos de capas distintas.
- **Arreglo**: (a) que `medir.ts` cuente aparte las parejas de la misma capa y las del eje `x` (límite: 0 siempre) y las de altura entre capas distintas; (b) medirlas también en unas 100 combinaciones con semilla que incluyan filtros; (c) repetir la elección de pesos con los datos del escáner nuevo y, a igualdad de cruces, quedarse con la que dé 0; (d) lo que quede, apuntarlo en `registro.md`.

### 3. Con algo seleccionado, pasar el ratón recoloca sus flechas

- **Requisito**: aceptación 9, «sin que se mueva nada». La propuesta afirma que pasar el ratón «no puede mover nada»; es cierto para las cajas, no para las flechas.
- **Por qué**: cada `pasar` vuelve a trazar todas las flechas juntas. La referencia traza primero los pasos y el resto de más corta a más larga, y cada una paga por cruzar las anteriores. Las del nodo bajo el ratón se cuelan antes que las del seleccionado.
- **Prueba** (mi copia, mapa cerrado): en **53 de 168** parejas seleccionado + ratón cambia de recorrido alguna flecha del seleccionado; 79 de 798 flechas. Al salir, vuelven a saltar.
- **Arreglo**: trazar por turnos: pasos, las que tocan `seleccionado`, `extra` y, al final, el resto. Basta con ordenar por ese turno antes que por largo, y las fijas salen siempre igual. De paso se pueden guardar las ya trazadas mientras no cambien las cajas, y pasar el ratón solo traza las nuevas. Test: las rutas de la selección son idénticas con y sin ratón.

### 4. Por encima de 40 rótulos, las carpetas pierden el suyo

- **Requisito**: el anexo 2 dice que entonces se enseñan «solo los de las **carpetas** y los de mayor prioridad».
- **Propuesta**: a partir de 40 «solo entran los de prioridad 0 y 1». Las carpetas son la 2 y la 3. Además, la 2 las mezcla con toda pieza que no esté `igual`, y en esta rama son 92 de 156.
- **Prueba** (medido): con `front/api` y `back/territorio` abiertos enteros hay **10 carpetas cerradas y 49 piezas cambiadas** compitiendo en la prioridad 2. Con tres niveles abiertos, 13 contra 53. Una cerrada sin rótulo es una losa lisa: se pierde «controller · 15 de 15», que es lo único que dice cuánto ha cambiado (aceptación 8).
- **Arreglo**: prioridades 0 pasos, 1 seleccionado y `marcas`, 2 **carpetas**, 3 piezas no `igual`, 4 lo demás, 5 apagados. El tope de 40 solo afecta a las 3, 4 y 5.

## Fallos medios

### 5. Las flechas a trazos no salen al pasar el ratón, si se hace como está escrito

- `elegirFlechas` **primero** filtra por `grupos`. Después, las de trazos se buscan recorriendo piezas escondidas.
- **Caso**: se esconde `back/territorio/usecase` y se pasa por un controlador: `grupos = [{de: [controlador], a: null}, …]`. La relación `usecase → domain` no toca al controlador, así que el filtro ya la ha quitado y el camino se corta. Como el mapa se abre sin flechas, casi siempre hay `grupos`: fallaría en el uso normal (aceptación 11).
- **Arreglo**: el orden es versión y lectura → relaciones a trazos entre visibles → `grupos` sobre las puntas resultantes → subir y juntar. Con un test de ese caso.

### 6. Nadie enseña las líneas exactas ni el estado en palabras al pasar

- El anexo 2 lo pide dos veces: el número exacto «sale al pasar por la pieza», porque el logaritmo no distingue 100 de 200 líneas, y el estado se dice con palabras. También pide el estado en el borde del rótulo.
- En la propuesta solo hay un `aria-label`, que con ratón no se ve. Ni `figuras.ts`, ni la API, ni «lo que no se ha comprobado» lo nombran.
- **Arreglo**: el nodo bajo el ratón o con el foco lleva un rótulo ampliado, «municipio-listado · nuevo · +87 −0», con prioridad 1. Los datos ya están en el grafo. Mejor que `<title>`, que tarda, no sale con teclado y se pierde al reemplazar la capa.

### 7. `apagados` está en la API y en ningún otro sitio

- No se dice su opacidad ni su prioridad de rótulo, y el anexo 2 sí: «pierden el rótulo antes que tapar a otro, y lo enseñan al pasar». Es lo que sostiene el hilo (aceptación 22).
- También hace falta en «Comparar con…», donde el camino de provincia va en gris: no se dice si sus **piezas** van apagadas, y entonces perderían el nombre.
- **Arreglo**: opacidad en `ajustes.ts` (0,15 pieza y 0,4 carpeta, como el prototipo), la prioridad 5 del fallo 4, y una excepción: las piezas que son punta de una flecha `comparar` conservan el rótulo, en gris.

### 8. El trazado bloquea la página en mapas normales

- El flujo dice «5-64 ms en las vistas medidas»; la tabla del apartado 4, hasta **280 ms** con 17 carpetas abiertas y 636 con todo. Es síncrono, en cada pasada del ratón.
- **Mi copia**, con 14 carpetas abiertas (todas las de los dos primeros niveles): mediana 83, p90 291 y máximo 580 ms con celda 0,2; 33 / 121 / 229 con 0,3. Cerrado: 17 / 54 / 104 y 4 / 15 / 15. Ninguna de las 428 flechas pisa un edificio con ninguna de las dos celdas.
- **Arreglo**: guardar las rutas ya trazadas (fallo 3), con lo que repetir un nodo es gratis, y bajar a celda 0,3 antes de 15.000 celdas: el mapa **cerrado** ya tiene 14.023. Poner un límite de tiempo en los tests lentos.

### 9. «Medidas parecidas a las de ELK» se apoya en tres casos

- La propia propuesta reconoce 4-6 cruces contra 0 en `back/db`.
- **Mi copia**, sumando el mapa cerrado y el centrado en cada una de las 44 carpetas interiores: **427 cruces contra 371** con `orden.json` (+15 %) y 4.907 de largo contra 4.702 (+4 %). Casi todo sale de `front/shared/ui` (151 contra 109, con 46 flechas). En `back/shared/exception` gana el propio, 2 contra 8.
- No justifica 1,65 MB, pero se decide con esos números y no con «20 contra 22».
- **Arreglo**: añadir a `medir.ts` «centrado en cada carpeta» y usar esa suma para elegir pesos y barridos. Si no baja, recuperar el repaso solo en la carpeta peor.

## Fallos menores

- **10. Pulsar un número agrupado es ambiguo.** Al cerrar `back` en «Listado por páginas» el rótulo dice `3–8`, y `pulsar-paso` lleva un solo `paso`. Arreglo: manda el primero del grupo o, si el actual está dentro, el siguiente. Con test.
- **11. Regla de rótulos contradictoria.** Los *duros* «nunca se pisan», pero sin sitio un paso «se encima sobre uno de menos prioridad». Falta qué pasa si todo lo que estorba son pasos. No está probado y es la garantía de la aceptación 10. Arreglo: retirar el otro y volver a colocar; si no lo hay, ir al borde de la zona con línea guía.
- **12. `aria-activedescendant` necesita un rol que lo admita.** En un `<svg>` sin `role` no lo anuncia un lector de pantalla. Arreglo: `role="application"` o `tree` en el `<svg>`, `role` en los nodos y un `id` válido en cada uno (los del grafo llevan `/`).
- **13. El prototipo se ha borrado.** Las cifras que deciden la arquitectura no se pueden repetir. Arreglo: la primera tarea del visualizador es `orden.ts`, `colocar.ts`, `rutas.ts` y `medir.ts`, y repetir las tablas **antes** de pintar nada, como pide «lo primero, volver a medir».

## Comprobado y correcto

- **Peso de ELK**: 1.649.276 B, y 478.786 con gzip. Exacto.
- **`tapa`**: la fórmula es correcta con la proyección del prototipo, y de ella sale que una flecha por el centro de una cara trasera solo pierde 0,5.
- **Pintar por `x + y`** es exacto con bases 1×1 que no se solapan.
- **Edificios tapados más del 60 %**: 0 de 156 con todo abierto (el peor, 51 %) y 0 en `back/db` (el peor, 9 %). `V4__territorio` no estorba.
- **Las capas del back** salen `controller → usecase → domain → persistence`.

## Lo que conviene conservar

1. El orden propio en TypeScript, síncrono y en un solo fichero: quita 1,65 MB, el «Calculando…» y `Orden` de la API, y cumple «solo Python» y `file://`.
2. Las carpetas con la cara de arriba en `z = 0`: evita sumar alturas por profundidad en flechas, rótulos y ratón.
3. `tapa` exacta en lugar del recorte a 1,6.
4. Alinear con todas las relaciones visibles, no con las flechas pintadas: las cajas no dependen del ratón.
5. Lo puro separado del DOM, con `MedirTexto` desde fuera, y una capa por `<g>` con `innerHTML`, sin comparar elementos.
6. `flechas.grupos`, `juntarEn`, `resaltados` y `compacto`: cada uno responde a un caso real.
7. `ajustes.ts` y la tabla de «dónde se toca cada cosa».
8. `pointerdown` + `pointerup` sobre el mismo `data-id`, y su lista sincera de lo no comprobado.

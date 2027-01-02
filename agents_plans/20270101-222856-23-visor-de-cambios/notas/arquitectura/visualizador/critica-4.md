# Crítica de la propuesta 4 (visualizador)

Medido el 2-1-2027 en una carpeta temporal ya borrada: datos de `prototipo.html`, `colocar.mjs` con los cambios 1, 2 y 3 del apartado 4, un Sugiyama propio rehecho desde el apartado 3 y Chromium con `file://`. Es una reconstrucción: el autor borró su código, así que los cruces no tienen que salir idénticos. No he rehecho el A*, los rótulos ni los 30 grafos recortados.

**Veredicto**: la base es buena y las cifras que la sostienen se confirman. Falla en la interacción, justo lo que el autor dice no haber programado, y en una garantía de estabilidad que no se cumple. Todo tiene arreglo sin cambiar los módulos.

## Fallos graves

### 1. Se pierden clics: se repinta entre apretar y soltar

`innerHTML` entero en cada `mostrar`, más `pasar` a los 60 ms: al llegar a un edificio y pulsarlo enseguida, el repintado cae con el botón apretado, el elemento apretado deja de existir y el navegador no manda `click`.

Prueba, con una página mínima que hace lo que dice la propuesta (repintado entero, espera de 60 ms y `closest` en `click`):

| Aprieta tras entrar | Suelta tras apretar | Resultado |
|---|---|---|
| 0 ms | 40 ms | se recibe `pulsar` |
| 20 ms | 90 ms | **se pierde** |
| 40 ms | 100 ms | **se pierde** |
| 150 ms | 90 ms | se recibe |

Pasa también con (−), (◎) y (✕): los dos últimos aparecen al pasar, o sea, con un repintado.

**Arreglo (probado, los cuatro casos pasan)**: no usar `click`. Guardar en `pointerdown` el id y en `pointerup` mirar qué hay debajo; si es el mismo, avisar. Mantiene el repintado entero. Hay que escribirlo en la propuesta y probarlo en Playwright con `mouse.down`, espera y `mouse.up`: `locator.click()` no lo detecta.

### 2. El mapa parpadea al pasar por una carpeta

Las flechas van en la capa 3, encima de las superficies (capa 1), con un trazo invisible de 12 px que se puede pulsar. Al pasar por una carpeta salen sus flechas, una queda bajo el ratón, ya no se está «en» la carpeta, se avisa `pasar: null`, las flechas desaparecen y vuelta a empezar.

Prueba: con el ratón **quieto** 1,5 s sobre una superficie por la que pasa una flecha suya, 24 avisos alternos `carpeta`/`null`; moviéndolo 1 px cada 100 ms, 35 en 2 s.

No es un caso raro. Con las carpetas de dos niveles abiertas en 1012×810 (15,3 px por unidad), parte del suelo libre de cada carpeta que queda a menos de 6 px de sus propias flechas:

| Carpeta | Flechas | Suelo afectado |
|---|---|---|
| `front/features/territorio` | 50 | 100 % |
| `front/shared/ui` | 64 | 95 % |
| `front/api` | 30 | 86 % |
| `back/territorio` | 8 | 46 % |

**Arreglo (probado: un solo aviso en los dos casos)**: para `pasar`, buscar el nodo con `elementsFromPoint`, saltándose las flechas; estas solo cuentan al pulsar. Añadir la prueba «ratón quieto sobre una carpeta: un solo aviso».

### 3. «0 de 351 cambian de lado» solo vale para los 8 casos elegidos

Las columnas y el orden dentro de cada una son fijos, pero la altura (`y`) entre columnas distintas se recalcula con lo abierto y lo visible. Aplico la métrica de la propia propuesta (se invierte el orden en x o en y), exigiendo más de 0,3 unidades a cada lado y sin contar `front`/`back` ni los dos sueltos:

| Cambio de un solo clic | Orden propio | `orden.json`, misma colocación |
|---|---|---|
| Abrir o cerrar una carpeta (41 clics) | 5 con cambios | 3 con cambios |
| Ocultar «nuevo» / «cambiado» / «receta» / «igual» | 4 / 9 / 3 / 5 parejas | 9 / 8 / 0 / 9 |

Ejemplo: al cerrar `back/trabajador` con dos niveles abiertos, su centro pasa de 0,64 por debajo de `back/sesion` a 0,80 por encima. Abrir o cerrar `front/shared/ui` mueve 6 parejas. Sale con los dos órdenes, así que es de la colocación, no de mi Sugiyama.

Consecuencias: la decisión 18 («para que nada cambie de sitio») no está garantizada, y el test «ninguna pareja cambia de lado entre estados» del apartado 9 falla en cuanto se pruebe algo más que los 8 casos. Además, por esa garantía se aceptan más cruces (71 frente a 58).

**Arreglo**:
- Decir qué se garantiza por construcción: el orden de columnas y el orden dentro de cada columna. Eso es un test exacto con estados al azar.
- Medir aparte los cambios de altura entre columnas **por cada clic posible** desde los estados normales, no entre 8 casos, e informar del número.
- Si molesta, probar a fijar la alineación de cada carpeta una vez, junto con el orden. Sin medir: puede dejar más hueco.

## Fallos medios

### 4. Falta lo que sale al pasar por una pieza

El diseño lo exige tres veces: el número exacto de líneas (es lo que compensa que 100 y 200 casi no se distingan), el estado con palabras (accesibilidad) y el rótulo de los apagados o de los que no caben. La propuesta pierde «más de la mitad» de los 202 rótulos con todo abierto y no dice cómo se recuperan. `Escena.encima` existe, pero ningún apartado dice qué pinta. Tampoco se dice quién lo hace, si el visualizador o la app.

**Arreglo**: el nodo de `encima` o `foco` recibe siempre rótulo, con la máxima prioridad después de los pasos y una segunda línea («Nuevo · +87 −0»). Se coloca **después** de los demás para no moverlos. Lo hace el visualizador: solo él sabe dónde cabe.

### 5. Los apagados no se tratan, y «Comparar con…» queda a medias

- La prioridad de rótulos no menciona `apagados`; el diseño dice que pierden el rótulo antes que tapar a otro.
- «Comparar» enciende **piezas** en gris (`comparar.visibles`) y no solo flechas. `extra` con papel `comparar` solo cubre las flechas. Si la app usa `apagados` para las piezas, no se distinguen de lo que está fuera del hilo y serían las primeras en perder el nombre, justo cuando hay que leerlo.
- Añadir esas piezas a `visibles` recoloca la vista. La propuesta no mide ese paso.

**Arreglo**: una lista `comparados` en `EstadoMapa` (gris, con rótulo) y un caso más en `medir.ts`: vista sin y con comparar.

### 6. «Antes» contradice el diseño de la app

Se pintan contornos a trazos de lo que aún no existía. El anexo 3 dice que «desaparece sin que lo demás se reordene». En la rama 23 son **72 de 156 piezas**: casi la mitad del mapa de «Antes» serían contornos de cosas que no existían. Falta decir además si llevan rótulo, si se pueden pulsar y qué pasa con las carpetas enteras nuevas, como `front/territorio`.

**Arreglo**: dejar el hueco vacío, como dice el diseño; el contorno, como opción de `ajustes.ts`, apagada.

Relacionado: el esquema del apartado 2 recoloca si cambia `version`, y el apartado 4 dice que `colocar` no la recibe. Hay que quitarla de la clave. Y dejar escrito, porque afecta a la app, que `visibles` lleva las piezas de las **dos** versiones: si la app quita las borradas en «Ahora», el mapa se mueve.

### 7. La cámara de la persona se pierde en cada (+) o (−)

Se respeta «hasta que cambien las posiciones», y abrir, cerrar o esconder las cambia siempre. Quien se acerca para leer una carpeta y abre otra dentro vuelve al mapa entero. Entrar poco a poco es el uso principal. Lo mismo al cambiar el tamaño del hueco: `ResizeObserver` vuelve a encajar.

**Arreglo**: si hay cámara manual, conservar la escala y dejar quieto en pantalla el nodo pulsado; reencajar solo al cambiar `encuadre`. Hace falta un modo de volver a encajar a petición: mandar el mismo `encuadre` no cambia nada. Basta un método `encajar()`.

## Fallos leves

### 8. `pulsar-paso` es ambiguo cuando una flecha lleva varios pasos

Dos pasos con las mismas puntas comparten flecha («3–8»), cosa normal con `back` cerrado, pero el aviso lleva un solo número. **Arreglo**: `pasos: number[]`, y la app elige.

### 9. Rótulos de pasos: garantías que se contradicen

Si no caben en 170 px «se ponen igualmente sin pisar otro número». No se dice dónde ni qué pasa si tampoco existe ese sitio, y el test exige 0 números pisados. **Arreglo**: ampliar la distancia hasta encontrar sitio, sin tope, solo para los pasos.

### 10. `flujo` aproximado

El propio texto lo reconoce. Con la misma aproximación me sale controller → usecase → domain → persistence. En los datos del prototipo las 19 relaciones `implementa` ya van de la interfaz a quien la implementa; en el JSON nuevo van al revés, con `flujo: "inverso"`. Invertirlas dos veces pone `persistence` junto a `usecase`: me pasó al rehacerlo. **Arreglo**: la conversión de los datos de prueba, en un solo sitio, y un test con esas cuatro capas sobre el JSON definitivo.

## Cifras comprobadas

| Cifra de la propuesta | Lo que me sale |
|---|---|
| ELK: 1.649 KB, 479 gzip; en el paquete, 456 gzip | Igual: 1.649 KB y 479; 451 minificado |
| Licencia EPL-2.0 o GPL-3 | Sí |
| Orden propio, unos 5 ms | 9 ms la primera vez y 2 después, en Node |
| `api`: 22 flechas y 42 cruces; con `enCarpeta`, 9 y 0 | 22 y 44; 9 y 0 |
| Cerrado: 33 flechas, 17 cruces | 32 y 24, con el trazado viejo y mi orden: no comparable del todo |
| Ningún edificio tapa más de media azotea | Sí: el peor, 30 % (`shared/ui/cargando`) |
| `V4__territorio` mide 2,86 | Sí |
| 0 cambios de lado | Solo entre los casos elegidos (fallo 3) |

## Lo que conviene conservar

- **Sugiyama propio en la página, sin ELK ni `afina`**: quita 450 KB comprimidos, la asincronía y la pregunta de la licencia, y deja el JSON sin datos de dibujo. Es su mejor decisión.
- **Puro hasta el texto del SVG** y un solo fichero con DOM: casi todo se prueba con `node --test`. Los fallos 1 y 2 no obligan a abandonarlo.
- **`enCarpeta`**: la mejora más visible de las medidas.
- **`tapado()` única** para coste, recorte de la punta y medida.
- **Flechas debajo y otra vez encima al 35 %**, suelo plano, `ajustes.ts` y la tabla «Se pide / Se toca».
- **`Aviso` como unión, `grupos` y `resaltados`**.
- **`medir.ts --svg`** y los topes en un test, con el del fallo 3 corregido.
- La lista sincera de lo no comprobado.

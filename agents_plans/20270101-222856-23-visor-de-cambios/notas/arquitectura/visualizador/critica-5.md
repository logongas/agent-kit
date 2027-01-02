---
description: Crítica adversaria de la propuesta 5 del visualizador de human-code, con los fallos por gravedad, la prueba de cada uno, el arreglo y lo que conviene conservar.
---

# Crítica de la propuesta 5

**En una frase**: la decisión de fondo (orden propio en TypeScript, en la página) aguanta; lo que falla es la U al esconder `front`, las flechas que saltan al pasar el ratón, la cámara que no se puede volver a pedir y varias cosas del diseño que la API no puede decir.

**Cómo se ha probado.** El prototipo del autor está borrado, así que se ha rehecho lo necesario con lo que dice el texto: orden propio, fichero 1×1, carpeta cerrada 2×2, muelle de 0,05, repaso de 6 vueltas y `colocar` con todas las relaciones de ejecución. Datos de la rama 23 sacados de `prototipo.html` (156 piezas, 46 carpetas), en Node 24. No es su código: los tiempos no son comparables uno a uno (mi repaso no se salta niveles y es unas 2,2 veces más lento). **(medido)** es lo que he ejecutado; **(leído)**, lo que se deduce del texto.

## Graves

### 1. Esconder `front` le da la vuelta a todo `back`

- **Qué pasa**: la propuesta conserva «raíces en U y la segunda en espejo» tal cual la referencia. Allí el espejo depende de la posición **entre las raíces que se ven** (`k % 2` sobre `todo.it`, C:99-101), y con una sola raíz no se aplica. Al esconder `front` con (✕), `back` pasa a ser la primera y se pinta de izquierda a derecha.
- **Prueba (medido)**: con `back/territorio` abierta, esconder `front` cambia de lado **24 de 27** parejas de hermanos (`controller` ↔ `domain`, `sesion` ↔ `territorio`…). Con el `orden.json` de ELK sale lo mismo. También pasa si un filtro deja `front` sin piezas.
- **Por qué es grave**: rompe la decisión 18 («nada cambia de sitio») y el punto 7 de aceptación, y contradice el apartado 3, que dice que entre columnas está garantizado. Los 17 casos medidos no lo ven: ninguno esconde `front`.
- **Arreglo**: que el espejo salga del índice de la raíz en `orden[""]`, no de lo visible, y se aplique también con una sola raíz. Con eso da **0** en los dos casos probados **(medido)**. Añadir a `medidas.ts` los casos «sin `front`» y «sin `back`».

### 2. Al pasar el ratón se mueven las flechas que ya estaban

- **Qué pasa**: «al pasar por un nodo no se mueve nada por construcción» solo vale para los nodos. `trazar` recibe todas las flechas juntas, y el trazado de la referencia las pone de corta a larga, con coste por cruzar y por ir encima de otra. Con una pieza seleccionada, las del nodo bajo el ratón entran en medio y desvían las demás.
- **Prueba (medido)**: con `front/api` abierta, en **126 de 380** parejas (seleccionada, bajo el ratón) cambia el camino de alguna flecha de la seleccionada; 208 de 1.938 flechas.
- **Arreglo**: que `grupos` tenga orden y se trace grupo a grupo: las del primero no ven a las siguientes. Los pasos, antes que todo. La app pone la selección primero y el ratón después. Un test: los caminos del grupo 1 son idénticos con y sin el grupo 2.

### 3. No se puede volver a pedir el encuadre

- **Qué pasa (leído)**: si la persona mueve la cámara, se respeta «hasta que cambien `encuadre`, `visibles` o `abiertas`», y `mostrar` no toca la cámara si son iguales. Entonces:
  - «Ver todo» en el estado inicial, después de arrastrar, no hace nada: el estado ya es el inicial;
  - buscar otra vez la misma pieza, o pulsar el mismo aviso de «Qué mirar», no la encuadra;
  - no hay forma de volver a ver el mapa entero si uno se pierde.
- Al revés también molesta: con la persona acercada a una carpeta, pulsar un (+) cambia `abiertas` y la cámara vuelve a `"todo"`. Y acercarse a mano es lo que la propia propuesta manda hacer con todo abierto.
- **Arreglo**: un método `encuadrar()` en `Visualizador` (o un contador en `encuadre`) que fuerce el encaje. Al abrir o cerrar con la cámara movida a mano, conservar la escala y dejar quieta en la pantalla la carpeta pulsada.

### 4. «1 pasada hasta 1.000 nodos» congela la página

- **Qué pasa**: el coste crece mucho más que los nodos. Sus propias cifras ya lo dicen: 0,65 s con 202, 3,7 con 404 y 10 con 606.
- **Prueba (medido, mi versión, 1 pasada)**: 0,44 s con 202 nodos, 2,7 con 402, 8,5 con 602, 19 con 802 y **31 s con 995**. La suya es más rápida: con la misma proporción, **entre 7 y 14 s (estimado)** de página bloqueada justo antes del salto a 0 pasadas. La propuesta no mide nada entre 300 y 1.000 con 1 pasada.
- **Arreglo**: no cortar por número de nodos sino por trabajo: un **tope de evaluaciones** de `colocar` ponderado por nodos (por ejemplo, `evaluaciones × nodos ≤ N`). Sigue siendo determinista, porque no usa el reloj, y el tiempo queda acotado para cualquier rama. Sobran los tres escalones.

## Medios

### 5. La ficha al pasar no existe

- **Qué falta (leído)**: el diseño pide que al pasar salga el número exacto de líneas («100 y 200 casi no se distinguen») y que el aviso diga el estado con palabras. En la propuesta eso solo está en `aria-label`, que no se ve. Tampoco dice si lo pinta el visualizador o la app, ni con qué posición.
- Tampoco se dice cómo sabe `pedirRotulos` cuál es el nodo bajo el ratón: los apagados y los rótulos perdidos salen «solo al pasar», pero `resaltado` se define como «el de la zona de la captura».
- **Arreglo**: que `resaltado` sea **el nodo bajo el ratón o bajo la zona**, y que el visualizador pinte junto a él una ficha: nombre, estado con palabras, `+87 −0`. Con ella, un rótulo perdido (como `municipio-api`) deja de ser un callejón sin salida.

### 6. La API no puede decir cosas que ya están aceptadas

Las tres salen de `objetivo.md` o del anexo 3 **(leído)**:

| Qué hace falta | Por qué no cabe | Arreglo |
|---|---|---|
| Atenuar los pasos al pasar o seleccionar dentro de una vista (hueco 5), y en «Antes» los que aún no existían | Ni `pasos` ni `Flecha` llevan nada de apagado | `Flecha.apagada`; en «Antes» se deduce del `en` de las puntas; en lo demás, si hay `pasos` y `flechas` a la vez, los pasos se atenúan |
| Al ver código, el mapa pequeño «con solo el rótulo de la pieza» | Solo se quitan rótulos con `apagados`, que además baja la opacidad | `soloRotulos: Id[] \| null` |
| Pasos juntos al cerrar | `Flecha.paso` es un solo número y `pulsar-paso` también | Ver el siguiente párrafo |

Al cerrar `back` en «Listado por páginas», los pasos 4 a 8 quedan con las dos puntas en `back`; en los dos recorridos, del 4 al 9 **(medido)**. No hay flecha que pintar y el rótulo tiene que decir un tramo (`3–8`). La propuesta no lo nombra: falta la regla de qué texto sale y qué `paso` avisa al pulsarlo. Lo más simple: el primero del tramo.

### 7. Se ha medido en un mapa más grande que el de verdad

- **Qué pasa**: los rótulos se midieron a 1000×760, que es el mapa a 1600×900. El punto 29 de aceptación pide también 1280×800, y ahí el mapa mide unos **692×714**, o **624×714** con captura (1280 − 236 − 420).
- **Prueba (medido)**: la escala de «Una provincia» baja de 20,7 a 12,6; la de «Municipios», de 19,8 a 12,1; la de «Listado por páginas», de 30 a 18. Con un colocador de rótulos sencillo (sin botones ni nombres del suelo, así que optimista), los perdidos en 15 casos pasan de **2 a 18** de 255, todos de prioridad 3.
- **Arreglo**: medir en los dos tamaños y poner el límite del test en el pequeño. Hace más necesaria la ficha del fallo 5.

### 8. El rótulo no cabe en la carpeta de 2×2

- **Qué pasa**: «a escala 46 cabe encima un rótulo de unos 159 px». Esos 159 son la diagonal del rombo: para un rótulo de 22 px de alto quedan unos 121. Y el mapa cerrado no va a 46, sino a 32-35, con una diagonal de unos 119 **(medido)**. «controller · 15 de 15» pide unos 153 px más los márgenes.
- **Consecuencia**: la razón para el 2×2 no se sostiene; el rótulo irá casi siempre por fuera y pisará a los vecinos.
- **Arreglo**: mantener 2×2 por lo que sí es cierto (se distingue de un edificio) y partir el rótulo de la carpeta en dos líneas, nombre y «15 de 15».

### 9. El teclado queda a medias

- **Qué pasa (leído)**: el foco interno no avisa de nada. Quien usa el teclado no puede ver las flechas de un nodo sin seleccionarlo, ni la ficha. Además, `aria-activedescendant` necesita que el SVG tenga un papel que lo admita (`application`, `tree`…), y la propuesta solo da `role="img"` a los nodos.
- **Arreglo**: que mover el foco emita `pasar`, igual que el ratón. SVG con `role="application"` y `aria-label`; nodos con `role="button"`. Que Tab sea una sola parada se aparta del anexo: es razonable, pero va a `registro.md`.

## Menores

- **La tabla de tiempos compara cosas distintas.** Los 2,3 s de ELK incluyen el repaso con 24 vueltas; los 0,65 s son con 6 y saltándose niveles. ELK solo, sin repaso, tarda **0,3 s**, y con 6 vueltas el total baja a 1,9 **(medido)**. La ventaja de velocidad es casi toda de haber optimizado el repaso. La razón buena para quitar ELK es el peso, y basta.
- **«0 parejas de 3.120» es suerte de los casos elegidos.** Abriendo y cerrando carpetas al azar (480 pasos), con mi versión hay alguna en 5: casi siempre `BancoApplication` y `db` **(medido)**. Es poco y el texto reconoce que no es garantía, pero el test debería usar esas secuencias y no solo las vistas.
- **`version` está en un sitio y falta en otro**: el esquema de `mostrar` la cuenta para mover la cámara, y el apartado 4 no. Como el sitio es el mismo en las dos versiones, al pasar a «Antes» la cámara no debería moverse.
- **Un `id` desconocido lanza un error**, pero el estado va en la dirección de la página. Un enlace viejo, abierto con otra versión del HTML, dejaría el mapa en blanco. Que la app limpie los `id` al leer la dirección; escribirlo en el contrato.
- **Doce módulos es mucho reparto** para unas 900 líneas: `escena.ts` solo junta llamadas y puede ir en `visualizador.ts`. No estorba; no es motivo para rechazarla.
- **Lo más arriesgado está sin construir**: animación, botones, píldoras, «Antes» y rótulos estables. El texto lo dice con honradez. Las tareas deberían empezar por ahí y no por el orden, que ya está resuelto.

## Lo que aguanta y conviene conservar

- **Orden propio en la página, sin ELK.** El peso es cierto: 1.496 KB minificado y 451 KB con gzip **(medido)**. Con un Sugiyama corto, hecho solo con su descripción, salen las mismas capas: `controller → usecase → domain → persistence` y `app → … → ui → api → util` **(medido)**. Se puede volver a hacer sin el prototipo.
- **`colocar` sin las flechas**: el sitio depende solo de `abiertas` y `visibles`. Filtrar por estado no cambió de lado ninguna pareja **(medido)**.
- **No tocar el JSON** y no guardar el orden.
- **`tapa()` exacta**, compartida por el trazado y las medidas, en lugar del tope de 1,6.
- **Una sola frontera con el DOM**, con el ancho del texto como parámetro.
- **Flechas debajo de los edificios y repetidas al 30 %** encima.
- **`grupos`, `juntas`, `pulsar-fondo`** y `Aviso` como unión.
- **`ajustes.ts` con la tabla de qué pasa al cambiar cada valor**, y los tests con límites en lugar de números exactos.
- **El muelle de 0,05** y quitar el trato especial a los *mappers*.
- **Marcar lo medido, lo supuesto y lo no construido.**

## Veredicto

Sirve como base. Antes de sacar tareas hay que arreglar los cuatro graves (ninguno obliga a cambiar la arquitectura) y completar la API con la ficha, los pasos atenuados, `soloRotulos` y el tramo de pasos.

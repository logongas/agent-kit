---
description: Tareas para construir el visualizador de human-code (human-code/lib/visualizador), el mapa isométrico en SVG, en cinco fases que empiezan por volver a medir la colocación y acaban con el mapa completo, su página de prueba y sus tests de navegador.
sources:
  - resource: diseno/2-visualizador.md
  - resource: diseno.md
  - resource: notas/arquitectura-visualizador.md
---

# Tareas 2 · El visualizador

Construir `human-code/lib/visualizador/`: recibe un `grafo.json` y un `EstadoMapa` y pinta el mapa isométrico de carpetas y ficheros. Es la segunda de las cuatro piezas: va después de la 1 (el JSON del grafo) y antes de la 3 (la app).

## Intención

La de [diseno.md](diseno.md#intención): que una persona entienda qué ha cambiado una rama y cómo está construida, entrando poco a poco. Esta pieza es lo que se mira: si el mapa baila, si una flecha pisa un edificio o si un rótulo tapa a otro, no se entiende nada, aunque lo demás esté bien.

Por eso se empieza por **medir**: la colocación se probó con otras figuras y después con un prototipo que se borró. Se construye primero lo que coloca y traza, se mide con los datos de verdad y solo entonces se dibuja.

Es una versión inicial: la persona pedirá muchos cambios al usarla. Se prefiere que funcione entero y sea fácil de retocar a que sea perfecto.

## Contexto

- **Qué hace**: el [anexo 2](diseno/2-visualizador.md), que es el contrato. **Cómo está hecho**, con el código ya probado: [arquitectura-visualizador](notas/arquitectura-visualizador.md). Si se contradicen, manda el anexo.
- **Qué se conserva del prototipo** (colores, proyección, grosores): [objetivo.md](notas/objetivo.md#2-lo-que-hay-que-conservar-del-prototipo). El prototipo se abre en el navegador: [prototipo.html](diseno/referencias/prototipo.html); lo que ya no vale de él está en [Referencias](diseno.md#referencias).
- **Comprobado al escribir este plan**, en una carpeta temporal con los datos del prototipo:
  - El código de los apartados 5, 6 y 10 de la arquitectura compila sin errores con TypeScript 7.1.2 y las opciones de su apartado 11, ordena en 8 ms y da 0 parejas que cambian de lado de 20.786 y 0 cajas solapadas, en 60 estados al azar. Solo hubo que escribir los `import`, `cruces` y el tipo `Medido` (una `Caja` con `id` y `dentro: Medido[]`).
  - `playwright` 1.66.1 instala su Chromium con `pnpm exec playwright install chromium --only-shell`; si ya está, tarda medio segundo.
  - `pnpm` 12 da error al instalar `esbuild` si su script de instalación no está permitido o rechazado en `pnpm-workspace.yaml`. Basta `allowBuilds: { esbuild: false }`, como en `human-markdown/lib/front/pnpm-workspace.yaml`: trae el binario ya compilado.
  - `node --test '<patrón>'` **sale con 0 si ningún fichero cumple el patrón**: un patrón mal escrito parece que pasa.
  - Si se repinta con el botón del ratón apretado, `click` no llega y `pointerdown` más `pointerup` sí.

### Lo que tiene que estar hecho: la pieza 1

| Qué | Para qué se usa aquí |
|---|---|
| `human-code/lib/package.json` y `tsconfig.json`, uno para grafo, visualizador y app, con las opciones del [apartado 11](notas/arquitectura-visualizador.md#11-compilar-probar-y-medir) | Compilar y probar |
| `human-code/lib/grafo/` con los tipos del JSON (`Grafo`, `Nodo`, `Relacion`, `Id`…) y `crearArbol`, según [Lo que se necesita de lib/grafo](notas/arquitectura-visualizador.md#lo-que-se-necesita-de-libgrafo) | Recorrer el grafo |
| `human-code/example/grafo.json`: la rama 23 con su `flujo` de verdad, 156 piezas, 46 carpetas, 5 vistas con pasos y 8 pantallas | Medir y probar |
| `just setup`, `just build` y `just test-offline-fast` ya conocen `human-code/lib` | Comprobar cada fase |
| `agents_wiki/human-code/` y su apartado en `agents_wiki/index.md` | La wiki |

Si algún nombre es distinto en el código, **manda el código de la pieza 1**: se usa como está y no se hace otro igual.

### Lo que deja para la pieza 3

`crearVisualizador`, `alturaDe` y los tipos de la API, exportados por `visualizador/index.ts`. La API está entera desde la fase 2 y no cambia después.

## Reglas de todas las tareas

- Todo el código va en `human-code/lib/visualizador/`, con los módulos y las dependencias del [apartado 3](notas/arquitectura-visualizador.md#3-ficheros) de la arquitectura. Solo `visualizador.ts` toca el DOM; los demás son funciones puras.
- Todos los números y colores que se puedan retocar van en `ajustes.ts`, salvo los colores de estado, que vienen en el JSON.
- Ninguna dependencia en la página: ni ELK ni ninguna otra. De desarrollo, solo `typescript`, `esbuild`, `playwright` y `@types/node`.
- Nombres, textos y comentarios, en español. El código no nombra ningún proyecto, ni cita este plan. Los tests sí pueden usar los `id` del grafo de ejemplo.
- Los tests que no abren navegador van en `visualizador/tests/*.test.ts` y corren en `test-offline-fast`; los de navegador, en `visualizador/tests/navegador/*.test.ts`, en `test-offline-slow`. Se lanzan sueltos desde `human-code/lib` con `node --test '<patrón>'`, **mirando que el número de tests no sea 0**.
- No se hacen commits ni ninguna orden de git que escriba. No se toca `human-code/example/` ni el proyecto de prueba, que ni siquiera hace falta: los datos son los del ejemplo.
- No se hace el trabajo de otra pieza. Si falta algo pequeño de la 1 para seguir, se añade lo mínimo y se dice en el informe; si `grafo.json` o `crearArbol` no existen, la tarea falla.

## Las fases

1. [Medir la colocación](tareas-2-visualizador-001.md): orden, colocación, flechas y trazado, sin dibujar nada, y `node visualizador/medir.ts`, que imprime las medidas con los datos de verdad. Si sale peor, se ajusta aquí.
2. [Un mapa que se abre y se cierra](tareas-2-visualizador-002.md): las figuras y las flechas en SVG, la API completa, la página de prueba y el primer test de navegador.
3. [Rótulos, números y ficha](tareas-2-visualizador-003.md): las 13 vistas del ejemplo se leen, sin que un rótulo tape a otro ni se pierda un paso.
4. [Ratón, cámara, animación y teclado](tareas-2-visualizador-004.md): el mapa se recorre entero sin que nada baile.
5. [Antes, comparar, compacto y borrados](tareas-2-visualizador-005.md): lo que falta del contrato, y el repaso final. El visualizador queda completo.

Cada fase deja el kit compilando y con sus tests pasando. Ninguna deja nada roto a propósito.

## Decisiones

Valen las 32 de [diseno.md](diseno.md#decisiones) y las del [registro](notas/registro.md). Las que más pesan aquí:

- **4, 5 y 6**: color = estado, altura = cuánto cambia, en logaritmo; fichero = edificio de 1×1; carpeta = superficie de 0,3. La 4 es **candidata a ADR** (`agents_wiki/human-code/ADR.md`).
- **18**: el orden se calcula una vez y nada cambia de sitio. Según el registro, con un algoritmo propio, en la página y una vez por grafo. **Candidata a ADR** (el mismo fichero).
- **27**: el mapa se abre sin flechas.
- **Del registro**: filas fijas, suelo plano, carpeta nombrada = una punta, la API, el teclado, los contornos de «Antes», y los tests que solo fallan por reglas.

Las que se han tomado al escribir estas tareas, también en el registro:

- **`casos.ts`**, un módulo más: convierte una vista del JSON en un `EstadoMapa`. Motivo: hace falta para medir y probar antes de que exista la app.
- **La página de prueba se genera** (`visualizador/tests/prueba.ts`) y no se guarda en git. Motivo: lleva dentro el grafo entero y el código compilado.
- **Los tests de navegador, en `tests/navegador/`**. Motivo: el patrón de los rápidos no los coge por error.
- **«Claramente peor» tiene números**, en la [fase 1](tareas-2-visualizador-001.md). Motivo: quien lo aplica no puede preguntar.
- **Chromium lo instala `just setup`**. Motivo: es la receta de las dependencias, y si ya está no tarda.

## Documentación

Con el skill `k-wiki`. La wiki no cita los planes: lo que valga de la arquitectura se reescribe allí, con las cifras que dé el código de verdad y no las del prototipo.

| Al acabar | Qué se actualiza |
|---|---|
| Fase 1 | Página nueva `agents_wiki/human-code/visualizador.md`: qué es, módulos, el orden, la colocación, las flechas, cómo se mide y las medidas. `ADR.md`: los dos primeros de abajo |
| Fase 2 | En esa página: cómo se pinta, la API y quién manda en el estado, la página de prueba. En `index.md`, lo que hacen de más `setup` y `test-offline-slow` |
| Fase 3 | Rótulos, prioridades, números y ficha |
| Fase 4 | Cámara, animación, ratón y sus trampas, teclado. `ADR.md`: el tercero |
| Fase 5 | Antes y Después, comparar, `compacto`, borrados; «si quieres cambiar X, toca Y»; lo que no está probado. `ADR.md`: el cuarto. Repaso entero |

Siempre, además, `agents_wiki/index.md` si se crea una página o cambia una `description`. Los ADR llevan el número que toque en `agents_wiki/human-code/ADR.md` (si no existe, se crea). Texto propuesto:

```markdown
## ADR-NN · El color es el estado y la altura, cuánto ha cambiado, en escala logarítmica

**Contexto:** quien revisa una rama tiene que ver de un vistazo qué es nuevo, qué se repite y qué ha cambiado más.
**Decisión:** el color de un fichero es su estado y nada más. Su altura sale de las líneas cambiadas, en logaritmo, y uno sin cambios mide el triple que una carpeta.
**Alternativas descartadas:** altura proporcional a las líneas, con un tope: los edificios altos tapaban a los de detrás. Un color o una figura por tipo de fichero: las carpetas ya separan los tipos.
**Consecuencias:** 100 y 200 líneas casi no se distinguen por la altura: el número exacto lo da la ficha. Ningún otro elemento puede usar los colores de estado.

## ADR-NN · El orden del mapa se calcula una vez, en la página y con un algoritmo propio

**Contexto:** la persona se orienta por dónde está cada cosa: si al abrir, cerrar o filtrar algo cambia de lado, se pierde.
**Decisión:** al abrir la página, cada nodo recibe una columna y una fila dentro de su carpeta. Después solo se quitan los huecos de lo que no se ve. Lo calcula un Sugiyama propio, en `orden.ts`.
**Alternativas descartadas:** ELK: la misma calidad, pero 1,5 MB más en cada HTML y segundos de espera. dagre o ELK recalculando en cada vista: cambiaban de lado decenas de parejas. Acercar cada nodo a sus vecinos: dibujo más corto, pero cambia parejas de arriba abajo. Calcularlo en el escáner: un campo más en el formato, que solo entendería el visualizador.
**Consecuencias:** las posiciones dependen solo de lo abierto y lo visible. Si la rama cambia y se genera otro grafo, algo puede cambiar de sitio.

## ADR-NN · Lo que está bajo el ratón nunca mueve el mapa

**Contexto:** al pasar por una pieza se encienden sus flechas; si eso recoloca algo, el mapa baila y el ratón deja de estar donde estaba.
**Decisión:** lo del ratón va en un campo aparte, `resaltado`, que se traza después de lo demás y no cambia posiciones, cámara, rótulos ni las otras flechas.
**Alternativas descartadas:** un segundo método `resaltar()`: dos entradas que combinar. Meterlo en `flechas`: cambiaría los caminos ya trazados.
**Consecuencias:** las flechas del ratón esquivan a las que ya están, aunque su camino salga peor.

## ADR-NN · Los tests del mapa solo fallan por reglas, no por medidas

**Contexto:** la persona va a pedir muchos retoques de huecos, alturas y tamaños.
**Decisión:** un test falla si una flecha pisa un edificio, dos hermanos cambian de lado, un rótulo tapa a otro o se pierde un paso. Los cruces y el largo se miden y se imprimen con `medir.ts`.
**Alternativas descartadas:** topes de cruces o de largo, y comparar capturas: fallarían con cada retoque.
**Consecuencias:** tras tocar huecos o costes hay que lanzar `medir.ts` y mirar la tabla.
```

## Dudas pendientes

Ninguna.

## Descartado

Además de lo de [diseno.md](diseno.md#descartado) y el [apartado 15](notas/arquitectura-visualizador.md#15-descartado) de la arquitectura:

- **Guardar en git la página de prueba**: son más de un mega de datos repetidos, y quedaría vieja.
- **Esperar a la app para probar el mapa en el navegador**: los fallos de ratón y cámara se buscarían con el doble de código en medio.

## Fuera de alcance

- La app, `plantilla.html` y `compilar.mjs` (pieza 3), y el escáner (pieza 4). Tampoco se cambia el formato del JSON ni el ejemplo (pieza 1).
- Firefox, Safari y lectores de pantalla: solo se prueba con Chromium.
- Conservar el orden entre dos generaciones del grafo, y pulsar flechas con el teclado.

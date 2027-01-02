---
description: Por qué la forma del JSON de human-code está escrita una sola vez, en un esquema que Python interpreta sin dependencias; por qué en una relación «depende de» y «por aquí pasa la ejecución» son campos distintos; por qué en el mapa el color es el estado y la altura, cuánto ha cambiado; por qué el orden del mapa se calcula una vez, en la página y sin ELK; por qué lo que está bajo el ratón nunca mueve el mapa; por qué los tests del mapa solo fallan por reglas y no por medidas; por qué la plantilla compilada está en git y la vieja se detecta recompilando; por qué la app va en Angular y acaba en un HTML suelto; por qué el menú lo define la IA en el JSON y los filtros son fijos; por qué una interfaz y sus implementaciones son un solo edificio; por qué el diff va línea sobre línea, con solo la palabra distinta encendida; y qué se descartó en cada caso
---

# Decisiones de human-code

Cada una lleva un número `ADR-NN` correlativo que no se reutiliza. El 07 era de la primera app, que se borró.

## ADR-01 · La forma del JSON está escrita una sola vez, en un esquema que Python interpreta

**Contexto:** el JSON lo escribe Python y lo lee TypeScript. Comprobarlo no puede pedir nada que instalar, y la biblioteca estándar de Python no trae con qué comprobar un JSON Schema.
**Decisión:** la forma está en `/human-code/lib/grafo/grafo.schema.json`. `escaner/esquema.py` interpreta las palabras de JSON Schema que usa, y falla si aparece otra. En código solo se comprueba lo que el esquema no dice: referencias, saltos, líneas citadas.
**Alternativas descartadas:**
- *Comprobar cada campo a mano en Python*: dos copias de lo mismo, que se separan en cuanto se añade un campo.
- *El paquete `jsonschema`*: obliga a instalar algo.
- *Generar los tipos de TypeScript desde el esquema*: otra dependencia y un fichero generado, para unas 70 líneas que un test ya compara.

**Consecuencias:** un campo nuevo se añade en el esquema y en `tipos.ts` ([cómo](grafo.md#cambiar-un-campo)). Si el esquema necesita una palabra nueva, hay que enseñársela a `esquema.py`. Un campo desconocido es siempre un error.

## ADR-02 · «Depende de» y «por aquí pasa la ejecución» son campos distintos de una relación

**Contexto:** quien implementa una interfaz depende de ella, pero la ejecución va al revés, de la interfaz a quien la implementa. Con un solo sentido para las dos cosas, sale que un módulo común depende de uno de negocio, y es falso.
**Decisión:** `de` depende siempre de `a`, y `flujo` dice por dónde va la ejecución: `directo`, `inverso` o `no`. Una misma flecha nunca mezcla las dos lecturas.
**Alternativas descartadas:**
- *Guardar la relación en el sentido de la ejecución*: la dependencia sale al revés.
- *Guardar dos relaciones*: se pintan como un ciclo que no existe.

**Consecuencias:** un salto de un recorrido se busca con `flujo`, no solo con `de` y `a`. Quien pregunta «a quién afecta» tiene que subir de la clase a su interfaz.

## ADR-03 · El color es el estado y la altura, cuánto ha cambiado, en escala logarítmica

**Contexto:** quien revisa una rama tiene que ver de un vistazo qué es nuevo, qué se repite y qué ha cambiado más.
**Decisión:** el color de un fichero es su estado y nada más. Su altura sale de las líneas cambiadas, en logaritmo, y uno sin cambios mide el triple que el canto de una carpeta.
**Alternativas descartadas:**
- *Altura proporcional a las líneas, con un tope*: los edificios altos tapaban a los de detrás.
- *Un color o una figura por tipo de fichero*: las carpetas ya separan los tipos.

**Consecuencias:** 100 y 200 líneas casi no se distinguen por la altura: el número exacto lo da la [ficha](visualizador.md#la-ficha). Ningún otro elemento del mapa puede usar los colores de los estados.

## ADR-04 · El orden del mapa se calcula una vez, en la página y con un algoritmo propio

**Contexto:** la persona se orienta por dónde está cada cosa: si al abrir, cerrar o filtrar algo cambia de lado, se pierde.
**Decisión:** cada nodo recibe una columna y una fila dentro de su carpeta, una sola vez por grafo. Después solo se quitan los huecos de lo que no se ve. Lo calcula un Sugiyama propio, en `/human-code/lib/visualizador/orden.ts`, pensado para ejecutarse en la página al abrirla ([cómo](visualizador.md#el-orden)).
**Alternativas descartadas:**
- *ELK*: la misma calidad, pero 1,5 MB más en cada HTML y, con el repaso que necesitaba, segundos de espera.
- *dagre o ELK recalculando en cada vista*: cambiaban de lado decenas de parejas.
- *Acercar cada nodo a sus vecinos*: el dibujo es más corto, pero cambia parejas de arriba abajo.
- *Calcularlo en el escáner*: un campo más en el formato, que solo entendería el visualizador.

**Consecuencias:** las posiciones dependen solo de lo abierto y lo visible, y a cambio las flechas salen algo más largas. Si la rama cambia y se genera otro grafo, algo puede cambiar de sitio.

## ADR-05 · Lo que está bajo el ratón nunca mueve el mapa

**Contexto:** al pasar por una pieza se encienden sus flechas. Si eso recoloca algo, el mapa baila y el ratón deja de estar donde estaba.
**Decisión:** lo del ratón va en un campo aparte del estado, `resaltado`. Sus flechas se trazan después de las demás, y no cambia posiciones, cámara, rótulos ni los caminos de las otras flechas ([cómo](visualizador.md#el-ratón)).
**Alternativas descartadas:**
- *Un segundo método, `resaltar()`*: dos entradas que combinar, en lugar de un estado completo.
- *Meterlo en `flechas`*: cambiaría los caminos ya trazados.

**Consecuencias:** las flechas del ratón esquivan a las que ya están, aunque su camino salga peor, y la píldora de una que no encuentra sitio no sale.

## ADR-06 · Los tests del mapa solo fallan por reglas, no por medidas

**Contexto:** los huecos, las alturas y los tamaños del mapa se van a retocar muchas veces, mirando cómo queda.
**Decisión:** un test falla si una flecha pisa un edificio, dos hermanos cambian de lado, un rótulo tapa a otro o se pierde un paso o una marca. Los cruces, el largo de las flechas y las líneas guía se miden y se imprimen con `medir.ts` ([cómo](visualizador.md#cómo-se-mide)).
**Alternativas descartadas:**
- *Poner un tope de cruces o de largo*: fallaría con cada retoque, aunque el mapa quedara bien.
- *Comparar capturas*: lo mismo, y no dicen qué regla se ha roto.

**Consecuencias:** un mapa peor puede pasar los tests: tras tocar huecos o costes hay que lanzar `medir.ts` y comparar las tablas. Las medidas de las figuras sí están en algún test, porque son parte de lo que se promete.

## ADR-08 · La plantilla compilada está en git, y la vieja se detecta recompilando

**Contexto:** usar human-code no puede pedir Node, así que la página se guarda ya compilada, y se puede quedar vieja sin que se note.
**Decisión:** `/human-code/lib/plantilla.html` va en git. `compilar.mjs --comprobar`, en los tests rápidos, vuelve a compilar y compara los bytes ([cómo](plantilla.md)).
**Alternativas descartadas:**
- *Guardar una huella de las fuentes*: no ve un retoque a mano en la plantilla ni otra versión de una dependencia.
- *Recompilar en un hook de git*, como human-markdown: retrasa cada commit.

**Consecuencias:** las dependencias van con versión exacta, para que compilar dé siempre los mismos bytes. La plantilla va en el commit del código que la cambia, y un conflicto en ella se arregla compilando.

## ADR-09 · La app va en Angular y acaba en un HTML suelto

**Contexto:** quien revisa una rama quiere abrir un fichero sin arrancar nada. Y la app tiene que poder cambiarla quien ya conoce human-markdown.
**Decisión:** Angular y Angular Material, con el aspecto de human-markdown. `compilar.mjs` mete lo que deja `ng build` en una sola página, con la letra y los iconos dentro ([cómo](plantilla.md#compilar)). La app tiene sus propias dependencias, porque Angular pide otra versión de TypeScript que la de `grafo/` y `visualizador/`.
**Alternativas descartadas:**
- *TypeScript sin framework*: hay que hacer a mano los diálogos, los controles y el estado.
- *Servirla con un servidor*: hay que arrancar algo para mirar una rama.
- *La fuente de iconos entera*: 4 MB más en cada HTML.

**Consecuencias:** nada de carga diferida, porque todo tiene que salir en un solo JavaScript. Un icono nuevo se añade a la lista de SVG ([dónde](app.md#si-quieres-cambiar-algo)).

## ADR-10 · El menú lo define la IA en el JSON, y los filtros son fijos

**Contexto:** lo que hay que mirar de una rama depende de la rama.
**Decisión:** el menú son las `vistas` del JSON, en su orden. Solo es fija «Todo el código». Los filtros son siempre los mismos, valen para cualquier vista, están siempre visibles y ganan a la vista ([cómo se juntan](app.md#de-una-vista-y-unos-filtros-al-mapa)).
**Alternativas descartadas:**
- *Un menú igual para todas las ramas, o con grupos fijos*: enseña lo que no importa.
- *Filtrar pulsando la leyenda*: no se sabe que se puede.

**Consecuencias:** ningún código de la app conoce una vista concreta. Un filtro puede quitar el destino de un paso, y entonces ese paso no sale.

## ADR-11 · Una interfaz y sus implementaciones son un solo edificio

**Contexto:** en Java, casi cada clase de una capa tiene su interfaz, y quien revisa las mira como una sola cosa.
**Decisión:** por defecto, la interfaz sale con las líneas, el estado y las relaciones de todas. Lo hace la app con `fundir`, que da al visualizador otro grafo; un check las separa ([cómo](app.md#interfaces-e-implementaciones)).
**Alternativas descartadas:**
- *Saltarse las implementaciones con flechas a trazos*: parecen relaciones indirectas, y se pierden las de los modelos y los DTO.
- *Que lo haga el visualizador*: tendría que saber qué es una interfaz.
- *Heredar también las relaciones `implementa`*: inventa relaciones entre dos interfaces de la misma clase.

**Consecuencias:** el visualizador ordena cada grafo por su cuenta, así que al cambiar el check algunas cosas cambian de sitio. El código se lee siempre del grafo original ([dónde](app.md#ver-el-código)). Como la interfaz hereda lo que usa su clase, con las dos juntas una flecha ya no dice siempre quién depende de quién ([ADR-02](#adr-02--depende-de-y-por-aquí-pasa-la-ejecución-son-campos-distintos-de-una-relación)), y salen ciclos entre carpetas que en el código no están: para mirar las dependencias hay que separarlas.

## ADR-12 · El diff va línea sobre línea, con solo la palabra distinta encendida

**Contexto:** quien revisa no retiene lo que acaba de leer, así que lo de antes y lo de ahora tienen que verse a la vez.
**Decisión:** la línea de antes va pegada encima de la de ahora y partida igual que ella. Lo igual, apagado; se encienden solo las palabras distintas, enteras ([cómo](app.md#el-diff)).
**Alternativas descartadas:**
- *Dos columnas o un diff animado*: obligan a ir y volver con la vista, o a recordar.
- *Marcar letras sueltas*: no se lee qué ha cambiado.

**Consecuencias:** hace falta un emparejado propio, que ninguna biblioteca da: de la dependencia `diff` solo se usa la comparación de listas. Un tramo demasiado grande sale como borrado y nuevo, y se dice.

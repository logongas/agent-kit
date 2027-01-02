# Traspaso entre piezas

Lo que ha dejado dicho cada pieza y afecta a las siguientes. Si choca con un plan, manda lo que hay en el código.

## De la 1 (grafo)

- Con un `id` inexistente, `hijos`, `salen` y `entran` dan lista vacía; `nodo`, `pieza`, `esCarpeta`, `ruta` y `piezas` fallan. `""` vale en `hijos`, `ruta` y `piezas`, pero no es un nodo.
- El test de tipos compara campos, no valores: un valor nuevo de `flujo` o `grupo` se cambia en `tipos.ts` y en el esquema.
- `scripts/lib/comun.sh` tiene `entrar_human_code`.
- Los colores de los estados van como `#rrggbb` en minúsculas.
- El contrato no comprueba que una vista de pantalla tenga `pasos` vacío, que `parecido` lleve dos decimales ni que una pieza `"ambas"` tenga texto en las dos versiones.
- `clienteservice`, en minúsculas, se lee como «clientes» + «ervice» al buscar entidades.
- `fuera` solo tiene ruta y motivo: la foto montada desde el ejemplo no lleva esos 284 ficheros.
- Hasta que exista el escáner, el ejemplo solo se regenera con `desde_prototipo.py`.
- El Python solo se ha comprobado en la sintaxis de 3.8, no ejecutado con ella.

## De la 2 (visualizador)

Lo explica entero `agents_wiki/human-code/visualizador.md` («Lo que tiene que saber quien lo usa», «Antes y Ahora», «El mapa compacto»).

Para la 3 (app):

- **Código al lado**: el tamaño del contenedor y `mostrar` se cambian en la misma tarea y sin transición de CSS. La cámara de la persona solo vuelve al salir si el `encuadre` y las cajas son los de antes; `encuadrar()` en `compacto` la olvida.
- Pedir el mismo `encuadre` no mueve la cámara: para volver a centrar hay que llamar a `encuadrar()`. Seguido de `mostrar` es una sola animación.
- `visibles` lleva solo piezas: el `id` de una carpeta ahí no cuenta. En `apagados` y en los grupos, sí.
- `pulsar-flecha` da lo que se ve: carpetas, el sentido de la `lectura`, en un ciclo el orden de `id`, y en una a trazos, puntas sin relación directa. La flecha de un paso también avisa de `pulsar-flecha`.
- `comparar` solo pinta: la app añade las piezas a `visibles` y sus carpetas a `abiertas`. Hay un ejemplo de app mínima en `visualizador/tests/prueba-pagina.ts`, y de vista a `EstadoMapa`, con las marcas, en `visualizador/casos.ts`. `index.ts` no exporta ninguno de los dos.
- La ficha y los botones salen sin esperar a la app; `pasar` llega 60 ms después, y nunca mientras se anima o se arrastra.
- Las teclas del mapa (flechas, Intro, `+`, `-`, `c` y Supr) no llegan a la página mientras tiene el foco; Escape, `/` y las demás, sí. Tras Supr el foco pasa a la carpeta: otro Supr la esconde.
- No pide CSS y funciona con la política de seguridad de la página de prueba. Una letra con `@font-face` tiene que estar cargada antes de `crearVisualizador`.
- Todas las flechas con todo abierto tardan 2,8 s, y `mostrar` es síncrono. Pesa 40 KB.
- En los tests de navegador: esperar a que se quite `data-animando`; no usar `locator.click()`; `data-id` es solo de las figuras, y los rótulos llevan `data-rotulo`. Lo común está en `visualizador/tests/navegador/apoyo.ts`. El bloque de `test-offline-slow` ya coge `*/tests/navegador/*.test.ts`.
- En «Listado por páginas», en «Antes», ninguno de los 9 destinos existía: salen los 9 atenuados.

Para la 4 (escáner):

- El color de un estado tiene que ser `#rrggbb`: el mapa lo oscurece para las caras de los lados. Ninguno puede parecerse al gris de comparar, `#c2bdb4`.
- El orden del mapa no depende del orden del JSON, pero sí de los `id`: deciden los empates.
- «HTTP 16» cuenta los elementos de `detalle` de las `http`. Sin `detalle`, la flecha sale como una cualquiera.
- No está probado con más de dos raíces ni con otra rama. Los borrados solo se han probado con un grafo pequeño hecho a mano.
- `node visualizador/medir.ts grafo.json` y `node visualizador/tests/prueba.ts grafo.json`, desde `human-code/lib`, miden y enseñan cualquier grafo sin la app. Con otro grafo, el segundo genera la página, pero no se ha abierto para mirarla.

## De la 3 (app)

Lo explica entero `agents_wiki/human-code/app.md`. Para la 4 (escáner):

**Del JSON, qué usa la app y qué no:**

- **El menú son las `vistas`, en su orden y con su `nombre`.** El `grupo` solo sirve para poner `▣` en la página si es `pantalla`. Sin vistas, queda «Todo el código».
- **No se enseñan aún**: `comparar`, `notas`, el `codigo` de un paso, `avisos`, `fuera`, `receta` y las imágenes de `pantallas`. De estas solo salen las letras de las zonas y `▣`. Pero tienen que venir bien: `fundir` recorre `avisos`, `comparar` y `receta`.
- **Un rótulo que acaba en «+» sale tal cual** («MunicipioUseCase +»).
- **Las relaciones `implementa`, de la clase a su interfaz, deciden qué se junta** en un edificio, sin mirar el lenguaje. Si falta una, la clase sale suelta; si sobra, desaparece dentro de otra pieza.
- **El grafo fundido solo vive en el navegador** y no cumple del todo el contrato: no hay que pasarlo por el validador.
- **Colorea** `angular-ts`, `angular-html`, `scss`, `java`, `sql` y `properties`. Lo de otro `lenguaje` sale sin color, y lo dice. Otro más se añade en `LENGUAJES`, en `colorear.ts`.
- El diff depende de los textos `antes` y `ahora` de cada fichero, no del estado de la pieza.
- `localStorage` guarda los `id` de las carpetas ocultas para todas las páginas del navegador: si los `id` cambian de una ejecución a otra, se pierden.

**`construir.py`, que la app no ha cambiado:**

- Define su propio `ErrorHumanCode`, lectura y escritura: pasan a `comun.py`. Los tests cambian la plantilla con `PLANTILLA` y simulan el fallo al escribir con `os.replace`, los dos del módulo `construir`: si se mueven, se cambia ahí.
- `construir` devuelve solo los avisos; la ruta del HTML la calcula quien lo llama. Todavía trata toda imagen como PNG y no mira si sale de la carpeta ni si ya es `data:`.
- Lo lanzan sueltos los tests de navegador, en `construirEjemplo`, de `app/tests/navegador/apoyo.ts`.

**Los mensajes de error de la página** no nombran ninguna orden: dicen que hay que volver a generarla. Cuando exista `human-code.sh construir`, se puede decir en `core/grafo/grafo-service.ts` y en `main.ts`, y compilar con `just build`.

**La plantilla** pesa 1,7 MB, y 4,4 MB con el ejemplo y sus capturas.

---
description: Qué es la app de human-code (la página de Angular que enseña el grafo), qué hay en cada carpeta y quién importa a quién, cómo lee los datos y qué hace si no puede o si falla al arrancar, el marco de la pantalla y el menú, dónde vive el estado, el visor, cómo se pasa de una vista y unos filtros a lo que pinta el mapa, qué hace cada clic, cómo se funden una interfaz y sus implementaciones en un solo edificio y qué consecuencias tiene, cómo se ve el código de un edificio en un diálogo con pestañas, con qué límites se colorea y qué se ve de un fichero que ha cambiado, cómo se calcula y se pinta el diff línea sobre línea, los seis paneles de filtros, las carpetas ocultas que se recuerdan en el navegador, qué cuenta la barra de estado, los estilos, la letra y los iconos, qué se toca para cambiar cada cosa, cómo se compila y se prueba, y qué no está probado
---

# La app

La app es la página que abre quien revisa una rama. Es de Angular y Angular Material, está en `/human-code/lib/app/` y acaba metida en un solo
HTML ([ADR-09](ADR.md)): cómo se compila y cómo se le ponen los datos está en [plantilla.md](plantilla.md).

Se elige una vista en el menú, se recorre en el [mapa](visualizador.md), se filtra con los paneles de la derecha y la barra de abajo dice qué se está
viendo. El segundo clic en un fichero abre [su código](#ver-el-código), con lo que ha cambiado línea sobre línea. Una interfaz y sus implementaciones salen
juntas o por separado. Lo único que se ve y no funciona son tres de las cuatro alturas («Todas las líneas», «CC» y «CRAP»), que salen apagadas.

## Las carpetas

En `app/src/`:

| Carpeta | Qué lleva | Qué puede importar |
|---|---|---|
| `app/core/` | Lo que hay una sola vez: los datos (`grafo/`), los iconos (`iconos/`) y las carpetas ocultas (`carpetas-ocultas/`) | Nada de `shared` ni de `features` |
| `app/shared/ui/` | Piezas que no saben de human-code: `panel`, `check`, `grupo-radios`, `arbol-checks`, `conmutador`, `pestanas` y el marco de un diálogo, `dialogo` | Solo `shared/ui`. Sus tests sí usan `provideIconos`, de `core` |
| `app/shared/common/` | Las partes del marco: `main-layout`, `cabecera`, `menu-lateral` y `barra-estado` | `shared/ui` y `core` |
| `app/features/mapa/` | La única página, `paginas/mapa/`, que une las partes; el mapa, `componentes/visor/`; un `componentes/panel-*` por cada panel de filtros; el diálogo de código, `dialogos/codigo/`, y lo que lo pinta, `componentes/codigo/` | `shared` y `core` |
| `styles/` | Los estilos globales, por capas | |

- **Los tipos del grafo se importan de `/human-code/lib/grafo/index.ts`**, sin copiarlos. Puede usarlos cualquiera menos `shared/ui`.
- **Solo `componentes/visor/` importa `/human-code/lib/visualizador/`**, y solo de su `index.ts`. El resto de la app habla con el visor. Lo que
  otro necesita del visualizador lo vuelve a exportar un fichero de esa carpeta, como `borde-estado.ts`.
- **Nada de carga diferida** (`import()`, `loadComponent`, `@defer`): todo tiene que salir en un solo JavaScript, o no compila.
- **No hay router ni `HttpClient`**: es una sola página y no puede pedir nada.
- **Los componentes** llevan el prefijo `hc`, sin sufijo en la clase, y son `OnPush`. La plantilla y los estilos van en ficheros aparte.
- **Tiene su propio `package.json`**, con otra versión de TypeScript que `/human-code/lib`. Su `pnpm-workspace.yaml` hace falta: sin él, pnpm la
  tomaría por parte de `/human-code/lib`.
- **`tsconfig.json` no lleva `importHelpers`**, que Angular suele poner: con él no compila al importar el visualizador, porque desde fuera
  de la app no se encuentra `tslib`.

## Los datos, y cuando algo falla

`GrafoService` lee una sola vez el `<script id="datos">` de la página. No lanza errores: su `lectura` lleva el grafo y su árbol o, si no puede,
el motivo y un mensaje que dice qué hacer. `app.html` enseña la página o ese mensaje.

| Motivo | Cuándo |
|---|---|
| `sin-datos` | Lo que hay no empieza por `{`: es la plantilla sin construir |
| `otro-formato` | El `formato` no es `FORMATO` |
| `ilegible` | El JSON está roto, o falta algo sin lo que no se puede hacer el árbol. No comprueba nada más del grafo |

Si falla Angular, la página nunca se queda en blanco:

- **Antes de ejecutarse nada** (sin JavaScript, o un navegador viejo), se queda el texto que lleva `index.html` dentro de `<hc-app>`.
- **Al arrancar**, `main.ts` quita la página y dice que no ha podido. Angular da por bueno el arranque aunque falle la primera pintada, y por
  eso `main.ts` pone su propio `ErrorHandler`.
- **Después**, con la página ya pintada, el error solo va a la consola.

## El marco

`main-layout` solo coloca. Lo que va en cada sitio lo pone la página, con los atributos `cabecera`, `menu`, `filtros` y `barra`; lo que no lleva
ninguno va al centro.

- **Una entrada de Angular con uno de esos nombres también cuenta como atributo.** El visor tiene una que se llama `filtros`, y suelto saldría en
  la columna de la derecha: por eso la página lo mete en un `<div>`.

- **La página ocupa la ventana y no se desplaza.** Si no caben, el menú y los filtros se desplazan cada uno por su lado.
- **Por debajo de 1000 px de ancho** sale desplazamiento horizontal. No se esconde nada.

El menú lleva «Todo el código» y después las `vistas` del JSON, en su orden y sin mirar su `grupo` (`opciones-menu.ts`). «Todo el código» tiene
el `id` vacío.

- **`menu-lateral` no sabe qué es una vista**: recibe un árbol de opciones y el `id` de la elegida, y avisa de la pulsada. Quien lo usa decide si
  pasa a ser la elegida.
- **Ningún código conoce una vista concreta** ([ADR-10](ADR.md)): las escribe la IA para cada rama.
- **Sabe pintar opciones con hijas**, siempre desplegadas, aunque hoy la lista es plana.
- **La elegida se marca con `aria-pressed`**, no con `aria-current`: Material lo quita de una opción que no sea un enlace.

## Dónde vive el estado

Está en signals, en tres sitios:

| Quién | Qué guarda | Al cambiar de vista | Al cambiar un filtro |
|---|---|---|---|
| La página, `mapa.ts` | La vista elegida y lo marcado en los paneles, menos las carpetas ocultas | Los filtros se quedan como estén | La vista sigue |
| `CarpetasOcultasService` | Las [carpetas ocultas](#las-carpetas-ocultas) | Se quedan | Se quedan |
| El visor, `visor.ts` | Lo suyo (`EstadoVisor`): las carpetas abiertas, lo seleccionado, el paso marcado, lo que está bajo el ratón y el encuadre | Vuelve al principio | Se conserva, salvo lo que no existe al [juntar o separar las implementaciones](#al-cambiar-el-check) |

La página junta lo suyo y las carpetas ocultas en un solo `Filtros`, que es lo que recibe el visor.

Solo las carpetas ocultas se guardan en el navegador, y nada en la dirección: al recargar se vuelve a «Todo el código», con los demás filtros como al
principio.

## El visor

`hc-visor` envuelve el [visualizador](visualizador.md). Recibe el `grafo`, siempre el original, la `vista` (`null` es todo el código) y los `filtros`, y avisa con:

- **`abrirCodigo`**, al pulsar un fichero ya seleccionado. Da el `id` del edificio, que puede llevar fundidas
  sus implementaciones. La página abre [el diálogo](#ver-el-código) con el grafo original, que es donde están.
- **`ocultarCarpeta`**, al pulsar (✕). La carpeta sigue en el mapa hasta que la página la pone en `carpetasOcultas`.
- **`resumen`**, lo que enseña [la barra de estado](#la-barra-de-estado): al empezar y cada vez que cambia. Pasar el ratón no lo cambia.

Su método `encuadrar()` vuelve a enseñar el mapa entero, también tras un (◎). Lo llama «Ver todo», en la barra de estado.

Lo que decide son funciones puras, sin Angular: `estado-mapa.ts`, qué se ve; `responder.ts`, qué hace cada clic;
`resumen-mapa.ts`, lo que se ve en números, y `fundir.ts` y `pasar-a-otro-grafo.ts`, las [interfaces y sus implementaciones](#interfaces-e-implementaciones). `visor.ts` solo las une:

- **Cada grafo que se enseña crea un visualizador nuevo** y destruye el de antes: también el fundido. Lo demás solo llama a `mostrar`, con el estado completo.
- **Al cambiar de vista llama a `encuadrar()` y después a `mostrar`.** El encuadre es `"todo"` en todas, y el visualizador no mueve la cámara si no cambia:
  sin la llamada, quien la hubiera movido vería la vista nueva descolocada. Seguidas son una sola animación.

### De una vista y unos filtros al mapa

`estadoDeMapa` da el `EstadoMapa` completo. Un filtro siempre gana a la vista ([ADR-10](ADR.md)). Los de partida son `FILTROS_AL_ABRIR`, en
`tipos.ts`: todos los estados menos «igual», la versión `ahora`, las flechas de lo que usa, las implementaciones juntas con su interfaz y ninguna carpeta oculta.

| Qué | De dónde sale |
|---|---|
| Piezas que se ven | Las de la vista, o todas, menos las de un estado sin marcar y las que están dentro de una carpeta oculta. **También las borradas**, aunque se vea «Después»: si no, el mapa se movería al cambiar de versión |
| Carpetas abiertas al empezar | Las de la vista. En «Todo el código», solo las raíces |
| Flechas de lo seleccionado y de lo que está bajo el ratón | Lo que usa (`loQueUsa`), quién lo usa (`quienLoUsa`), los dos o ninguno |
| Flechas de la vista | Salen siempre, con el papel `acompaña`, menos las que tengan una punta filtrada |
| Pasos | Salen siempre, menos aquellos cuyo destino quita un filtro. **Los demás conservan el número que tienen en el JSON.** Si lo filtrado es el origen, el paso sale sin flecha |
| Letras | A, B, C… en las zonas de la vista, en el orden de la pantalla, y `▣` en la página si la vista es de una pantalla. Un filtro no cambia la letra de las demás |

- **Al visualizador se le da `grafoDelMapa` del grafo que se enseña, no ese grafo tal cual.** Le añade una carpeta vacía, que no se pinta nunca, a la que apuntan los pasos sin
  destino: así conservan su sitio sin que salga un aviso en la consola. Para contar o recorrer se usa el que se enseña, sin ella. `fundir` va
  siempre antes: después, la quitaría por estar vacía.
- **`estadoDeMapa` no mira el filtro `implementaciones`**: juntarlas cambia el grafo que recibe, no el estado.
- **La `lectura` es siempre `dependencia`.** `comparar`, `apagados` y `compacto` no se usan.

### Qué hace cada clic

Las teclas del mapa avisan de lo mismo ([cuáles](visualizador.md#el-teclado)).

| Qué se hace | Qué pasa |
|---|---|
| Pulsar un fichero | Se selecciona y salen sus flechas |
| Pulsar el ya seleccionado | Abre [su código](#ver-el-código). Un doble clic llega como dos pulsaciones, así que hace lo mismo |
| Pulsar una carpeta | Se selecciona y, si está cerrada, se abre. Pulsarla otra vez no la cierra |
| Pulsar el fondo | Quita la selección y el paso marcado |
| Pulsar el número de un paso | Lo marca |
| Pulsar una flecha | Nada |
| Pasar el ratón | Se enciende lo que hay debajo, con sus flechas |
| (+) y (−) | Abren y cierran la carpeta, sin seleccionarla |
| (◎) | Selecciona la carpeta, la abre y acerca el mapa a ella |
| (✕) | Oculta la carpeta en todas las vistas, la marca en «Ocultar carpetas» y despliega el panel hasta ella |
| Supr en un fichero | Nada |

## Interfaces e implementaciones

Al abrir, una interfaz y las clases que la implementan son un solo edificio, el de la interfaz ([ADR-11](ADR.md)). El check «Implementaciones» las
separa. Lo hace `fundir(grafo)`, una función pura que da otro grafo y no cambia el que recibe. Una implementación es la pieza que está en el `de` de una
relación `implementa`, sin mirar el lenguaje ni la versión: también cuenta la que solo es de `antes`.

| Qué | Cómo queda |
|---|---|
| Líneas | La suma de las de todas |
| Estado | El suyo si coinciden; si no, el primero de `nuevo`, `cambiado`, `receta`, `igual`. `borrado` solo si lo están todas. Si se ha borrado alguna y las demás son `igual`, `cambiado` |
| Versiones (`en`) | La unión: `antes` y `ahora` dan `ambas` |
| Carpetas | La que se queda sin piezas se quita. Las demás están en las versiones de lo que les queda dentro |
| Relaciones | Las `implementa` entre las dos se quitan. En las demás, la interfaz ocupa el sitio de la clase. Se quitan las que van de una pieza a ella misma, y las repetidas de la misma `clase` se juntan en una |
| Vistas y pantallas | La interfaz va en el lugar de la clase, y se abren las carpetas que hacen falta para verla |
| Rótulos de una vista | La interfaz lleva el suyo, si lo tiene. El de la implementación se pierde |
| Pasos | No se quita ninguno. El que iba de una a otra queda de la interfaz a ella misma: conserva su número y su frase, sin flecha |

- **Si una clase implementa varias interfaces**, todas heredan sus líneas, su estado y sus relaciones. En las vistas, las pantallas y la selección la
  sustituye una sola: la que comparte más carpetas con ella y, si empatan, la primera por `id`. Esa se queda también sus ficheros y sus tests.
- **Si una interfaz implementa a otra**, se sube hasta la última.
- **Las piezas de un ciclo de `implementa`** se dejan como están.

### Lo que no se ve a primera vista

- **Al fundir pueden aparecer ciclos entre carpetas que en el código no están.** La interfaz hereda lo que usa su clase, que suele estar en otra
  carpeta. En el ejemplo, `MunicipioRepository`, de `domain`, pasa a usar `MunicipioDao`, de `persistence`, que ya usaba `domain`; y `ComprobadorUsuario`,
  de `back/shared`, pasa a usar piezas de `back/trabajador`. Con las carpetas cerradas, esa flecha sale con el color de los ciclos y dos puntas. **Para saber qué
  carpeta depende de cuál hay que marcar «Implementaciones».**
- **Las líneas de una clase con varias interfaces suman en todas**, así que la altura total de la barra las cuenta varias veces. En el ejemplo no se nota:
  la única que hay, `TrabajadorModuleImpl`, no tiene cambios.
- **En una vista que solo nombra la implementación, la altura total es mayor con las dos fundidas**: el edificio lleva también las líneas de la interfaz, que
  por separado no está en la vista.
- **Manda la carpeta de la interfaz.** Ocultar la de las implementaciones no quita el edificio, y ocultar la de la interfaz lo quita entero.
- **El grafo fundido no cumple del todo [el contrato](grafo.md)**: un paso puede ir de una pieza a ella misma, y una pieza `nuevo` o `receta` puede estar
  en `ambas` versiones, si se añade una clase a una interfaz que ya existía. Es solo para el mapa.

### Al cambiar el check

`grafoQueSeVe` da el original o el fundido, que se calcula una sola vez. El visor crea otro visualizador, así que **algunas cosas cambian de sitio**:
es el único filtro que lo hace. `pasarAOtroGrafo` pasa de uno a otro lo que guarda el visor:

- **Se conservan** las carpetas abiertas, lo seleccionado, el paso marcado y el acercamiento de (◎). Lo que se ha movido la cámara a mano, no: el visualizador no
  deja leerlo.
- **Lo que no existe en el otro grafo se olvida**, menos una implementación seleccionada, que pasa a su interfaz. Al separar, si la interfaz seleccionada no se
  ve y una implementación suya sí, se selecciona esa.
- **Se abren las carpetas que la vista abre en un grafo y no en el otro**: al separar, las que no existían; al juntar, las que hacen falta para ver la interfaz.

## Ver el código

Al pulsar un fichero ya seleccionado, `CodigoService` abre un diálogo con su código. Es lo único que lo abre, y si ya hay uno no hace nada. Está en
`features/mapa/dialogos/codigo/`, y lo que pinta el texto, en `features/mapa/componentes/codigo/`.

- **Se cierra con la ✕, con Escape o pulsando fuera**: solo se lee, así que no se pierde nada. El mapa queda como estaba, y el foco vuelve a él.
- **El código se lee siempre del grafo original**, estén o no fundidas las implementaciones. Del fundido solo sale el estado que va junto al
  nombre, para que sea el mismo que tiene el edificio en el mapa.
- **Una pestaña por fichero** (`pestanasDeCodigo`): los de la pieza, en su orden, y después los de cada clase que la implementa, por orden de `id`. En una
  interfaz salen **también con las implementaciones por separado**. Los tests de la pieza no salen.
- **Un fichero que no está en la versión que se mira lo dice**: «No existía antes» o «Ya no existe». De uno renombrado sale también la ruta de antes.

Qué se ve depende del fichero, no del estado del edificio: en uno `cambiado` puede haber ficheros iguales.

| Fichero | En «Después» | En «Antes» |
|---|---|---|
| Está en las dos versiones, con texto distinto | El [diff](#el-diff), con un botón para pasar a «Completo» | El texto de antes, entero |
| Igual, o solo está en una | El texto entero, sin botón | El texto de antes, si lo había |

Cada pestaña recuerda si está en «Cambios» o en «Completo». Eso, el coloreado y el diff se guardan mientras el diálogo está abierto, y nada más: al
abrirlo otra vez se empieza de nuevo. Lo desplegado en el diff se pliega al cambiar de pestaña o de modo.

### El coloreado

`colorear(texto, lenguaje)` parte el texto en líneas y cada línea en trozos con su color. Usa Shiki con su motor de JavaScript, sin WebAssembly, y el tema
night-owl, con los comentarios más claros (`COLORES_CAMBIADOS`): los suyos no se leen bien sobre este fondo. Se colorea al abrir la pestaña.

**Sale sin color, y dice por qué**, un fichero de más de 2 MB, con una línea de más de 5.000 letras o de un lenguaje que no está en `LENGUAJES`. El nombre
del lenguaje es el `lenguaje` del [JSON](grafo.md), que tiene que ser el que le da Shiki.

- **El texto se pinta como texto**, nunca con `innerHTML`: es código de cualquiera.
- **Las líneas largas se parten**: nunca hay desplazamiento horizontal.
- **Al copiar no salen los números**, porque los pone el CSS. Cada línea acaba en su salto, y un espacio de más en la plantilla se copiaría también: por
  eso llevan un `prettier-ignore`.
- **Solo se pinta lo que se ve**, con `content-visibility: auto` en bloques de 50 líneas. Línea a línea se desplaza peor: al navegador le cuesta más decidir
  que pintar. En el ejemplo, el mayor, `V4__territorio.sql`, de 8.381 líneas, tarda unos 0,7 segundos en abrirse y se desplaza a 60 fotogramas por segundo.

### El diff

La línea de antes va pegada encima de la de ahora, todo apagado menos las palabras distintas ([ADR-12](ADR.md)). Dos funciones puras lo
preparan, `calcularDiff`, que da una lista de filas, y `bloquesDeDiff`, que las convierte en lo que se ve; `hc-diff-de-codigo` lo pinta.

**Cómo se calcula.** Una fila es `igual`, `nueva`, `borrada` o `pareja`, que es una línea de antes con una o varias de ahora:

1. `diff.ts` busca las líneas iguales con la dependencia `diff`. Lo que queda entre ellas son los tramos que cambian.
2. `emparejar.ts` empareja, en cada tramo, cada línea de antes con un grupo de 1 a 10 líneas seguidas de ahora. Se parecen por las palabras que
   comparten, dos como poco si no son la misma línea con otra sangría, y de todas las combinaciones sin cruces gana la que más suma. Un
   comentario solo se empareja con comentarios. Una línea de solo signos, como `})`, se une a la pareja de al lado si la de antes empezaba o
   acababa por ellos.
3. `palabras-distintas.ts` dice qué se enciende en cada pareja: palabras enteras, nunca letras sueltas. Dos cambios separados por uno o dos signos se
   encienden como uno.

- **Una línea repartida en varias no es un cambio**: si tiene las mismas palabras no se enciende nada, y solo se dice. Si además cambia algo, la de antes se parte
  por el mismo sitio que la nueva, y sale solo encima de las líneas en las que hay algo distinto.
- **Si solo cambian los espacios**, las dos líneas se encienden enteras, para que no parezcan iguales. Un bloque que solo cambia de sangría sale
  así entero.
- **Los `\r\n` y el último salto no cuentan**. Si es lo único que cambia, se dice.
- **Un tramo demasiado grande sale sin emparejar**, primero lo borrado y después lo nuevo, y se dice. Hay dos topes en `diff.ts`: con más de
  `LINEAS_DISTINTAS_MAXIMAS` entre quitadas y puestas, solo se guarda lo igual del principio y del final; y si se pasa de `PESO_MAXIMO`, se dejan sin
  emparejar los tramos más grandes. **Al subir uno hay que volver a medir lo que tarda**: ningún test lo mira.

**Cómo se pinta.** Cada línea dice lo que es sin contar con el color:

| Línea | En el margen | Signo | Cómo se ve |
|---|---|---|---|
| De antes, en una pareja | «antes» | `−`, que no se ve, pero se copia | Lo distinto, tachado |
| De ahora, en una pareja | Su número | `~` | Lo distinto, en negrita y subrayado. Una raya donde solo se ha quitado algo |
| Nueva | Su número | `+` | Encendida entera, con fondo liso |
| Borrada | Nada | `−` | Tachada, con fondo rayado |

- **Lo igual sale plegado** («40 líneas iguales»), menos una línea a cada lado de lo que cambia, y se despliega al pulsarlo. Una sola no se pliega.
- **Lo encendido de una pareja pierde el color de Shiki**, para que se lea igual en cualquier palabra.
- **Se pinta por tandas de unas 50 líneas**, por lo mismo que en el coloreado. Una pareja o un grupo de parejas que solo cambian de sangría no se pueden partir.

## Los filtros

Cada panel recibe su parte de `Filtros` y avisa del cambio; quien lo guarda es la página. Lo que hace cada uno en el mapa está en
[De una vista y unos filtros al mapa](#de-una-vista-y-unos-filtros-al-mapa).

| Panel | Qué lleva | Al abrir |
|---|---|---|
| Estado | Un check por estado del JSON, en su orden. «Borrado» solo sale si hay alguna pieza borrada | Todos menos el de `igual` |
| Versión | «Antes» o «Después», que en el código es `ahora` | «Después» |
| Flechas | «Lo que usa» y «Quién lo usa» | «Lo que usa» |
| Altura de los edificios | «Líneas cambiadas», y las otras tres apagadas, con «más adelante» | No se puede cambiar |
| Java | «Implementaciones»: si [salen por separado](#interfaces-e-implementaciones) | Sin marcar: juntas con su interfaz |
| Ocultar carpetas | El árbol de carpetas del grafo original, para poder volver a enseñar una que solo lleva implementaciones | Las que se recuerdan, y el árbol desplegado hasta las hijas de las raíces |

- **El número de cada estado es el de todas las piezas del grafo que se enseña**, de las dos versiones. Solo cambia con
  «Implementaciones»: no baja al quitar estados u ocultar carpetas, ni al cambiar de vista.
- **La muestra de color lleva el borde de su estado en los rótulos** (`BORDE`, del visualizador). Alrededor se ve un poco del fondo del mapa:
  ese borde es claro y se perdería en el panel blanco.
- **`arbol-checks` no cambia la lista de marcados**: avisa, y quien lo usa decide. Con el teclado es una sola parada del tabulador: se recorre con
  las flechas, y Espacio o Intro marcan.

### Las carpetas ocultas

Una carpeta marcada no sale en ninguna vista, ni lo que lleva dentro. Lo de dentro sale en el panel marcado, apagado y tachado, pero **no entra en la
lista**: en ella solo están las que ha marcado la persona. Si había otra marcada dentro, sigue en la lista, y al desmarcar la de arriba continúa oculta.

`CarpetasOcultasService` las guarda en `localStorage`, en la clave `human-code.carpetas-ocultas`:

- **Es una sola lista para todas las páginas del navegador**, sean de la rama o del proyecto que sean: lo que se oculta en una sale oculto en
  cualquier otra que tenga una carpeta con ese `id`.
- **Los `id` que esta página no tiene se conservan al guardar**, pero ni cuentan ni salen en la barra: la página los quita antes de dárselos al visor.
- **Se guarda a partir de lo que hay guardado en ese momento**, no de la lista de la página, para que dos abiertas a la vez no se borren lo marcado.
  Una no ve lo que marca la otra hasta que se recarga.
- **Si lo guardado no vale o el navegador no deja leer, se empieza sin ninguna.** Si no deja guardar, valen hasta cerrar la página. No sale ningún
  error en la consola.

El (✕) despliega el árbol, pero no desplaza la columna: la carpeta puede quedar más abajo de lo que se ve.

## La barra de estado

`resumenDeMapa` saca los números del grafo que se enseña, así que una interfaz fundida cuenta como un solo fichero, y `barra-estado` los escribe, con punto en los miles y en singular si es uno.

| Qué dice | Qué cuenta |
|---|---|
| Ficheros que se ven, y el total | Las piezas que no quita la vista ni un filtro, **aunque su carpeta esté cerrada**: abrir una carpeta no cambia el número. Las dos cifras cuentan solo las que existen en la versión que se mira |
| Altura total | Las líneas añadidas más las quitadas de esos ficheros |
| Carpetas expandidas, y el total | Las abiertas que salen en el mapa: una abierta dentro de una cerrada no cuenta. El total son todas las del grafo que se enseña, en cualquier versión |
| Carpetas ocultas | Las marcadas que existen en el grafo que se enseña, sin las de dentro. **Una que solo lleva implementaciones no cuenta mientras están juntas**, aunque en el panel salga marcada |
| El paso marcado | Su número y su frase. Si no cabe, se corta la frase, que sale entera en el `title` |

A la derecha van el nombre de la vista y **«Ver todo»**, que vuelve a encuadrar el mapa entero. No cambia lo seleccionado, las carpetas abiertas ni los filtros.

El tipo `ResumenMapa` está en `shared/common/barra-estado/`, y no en el visor, porque `shared` no puede importar de `features`.

## Los estilos, la letra y los iconos

El aspecto y la forma de escribir los estilos son los de human-markdown ([sistema de diseño](../human-markdown/front/sistema-diseno/TEMA.md)):
las mismas capas, de `s01_utilities` a `s06_global`, BEM, y Material retocado con sus `*-overrides`. Aquí los tokens son `--hc-sys-*`.

- **Las gamas de color y las escalas son las de human-markdown, cortadas en el último paso que se usa**, con los intermedios aunque no los use nadie: así un
  número, como `--hc-sys-padding-6`, quiere decir lo mismo en las dos apps. Si hace falta un paso mayor, se añaden todos hasta ese. Los anchos llevan dos
  más, al final, y las opacidades, los anchos de las piezas de la pantalla y los colores del diff (`--hc-sys-color-diff-*`) son de esta app.
- **El foco es la excepción a los `*-overrides`** (`s02_vendor/material/_focus.scss`): en un check o un radio, el contorno de Material casi no se ve,
  así que va alrededor de todo el control.
- **El marco de foco del mapa lo pone el visualizador**, en el `style` de su `<svg>`, siempre que recibe el foco sin pulsarlo: también al cerrar con el ratón el
  diálogo de código. Como solo tiene que salir con el teclado, `visor.scss` lo quita con `:focus:not(:focus-visible)`. Es el único sitio con `::ng-deep` y
  `!important`, porque ese SVG no lo crea Angular. Lo comprueba `codigo.test.ts`.
- **La letra es Roboto**, un solo fichero con todos los pesos y solo el alfabeto latino. Va dentro de la página.
- **Los iconos son SVG sueltos** de Material Symbols, y solo van los de la lista `ICONOS`. El test de un componente que lleve uno necesita
  `provideIconos()`.

## Si quieres cambiar algo

| Qué | Dónde |
|---|---|
| Añadir un icono | Importar su SVG y ponerlo en `ICONOS`, en `core/iconos/iconos.ts`. En la plantilla, `<mat-icon svgIcon="close" />` |
| Un color, un tamaño o una letra | `$colores` y las demás escalas de `styles/s01_utilities/_variables.scss`, de donde salen los tokens |
| El ancho del menú o de los filtros, el mínimo de la página o el tamaño del diálogo | `$anchos` y `$altos`, en el mismo fichero |
| El fondo del mapa y del código | `$color-oscuro`, en el mismo fichero, y `COLOR.fondo`, de `visualizador/ajustes.ts`: tienen que ser iguales |
| Retocar otro control de Material | Un fichero suyo en `styles/s02_vendor/material/`, y su línea en `s02_vendor/_index.scss` |
| Qué sale en el menú | `features/mapa/paginas/mapa/opciones-menu.ts`. Las vistas están en el JSON, no en la app |
| Qué se ve con una vista y unos filtros | `estadoDeMapa`, en `features/mapa/componentes/visor/estado-mapa.ts` |
| Los filtros con los que se abre | `FILTROS_AL_ABRIR`, en `tipos.ts`, en la misma carpeta |
| Lo que lleva un panel de filtros | Su `features/mapa/componentes/panel-*` |
| Añadir un filtro | `Filtros` y `FILTROS_AL_ABRIR`, en `tipos.ts`; lo que hace, en `estadoDeMapa`; su panel, y unirlo en `paginas/mapa/mapa.html` |
| Qué se recuerda de las carpetas ocultas | `core/carpetas-ocultas/carpetas-ocultas-service.ts` |
| Qué cuenta la barra de estado | `resumen-mapa.ts`, en la carpeta del visor. Cómo lo dice, en `shared/common/barra-estado/` |
| Cómo se funden una interfaz y sus implementaciones | `fundir.ts`, en la misma carpeta. Lo que se conserva al cambiar el check, en `pasar-a-otro-grafo.ts` |
| Qué hace un clic o una tecla del mapa | `responder.ts`, en la misma carpeta |
| Qué pestañas salen al abrir el código | `pestanasDeCodigo`, en `features/mapa/dialogos/codigo/pestanas-de-codigo.ts` |
| Qué fichero abre con el diff | `cambia`, en `dialogo-codigo.ts`, en la misma carpeta |
| Colorear otro lenguaje | Importar su gramática de `@shikijs/langs` y ponerla en `LENGUAJES`, en `features/mapa/componentes/codigo/colorear.ts`. Cada una hace mayor la plantilla |
| El tema de los colores del código, o sus límites | El mismo `colorear.ts` |
| Qué líneas se emparejan en el diff | Las constantes y `parecido`, de `emparejar.ts`, en la misma carpeta |
| Qué palabras se encienden | `palabras-distintas.ts`, en la misma carpeta |
| Qué se pliega, o los textos del diff | `bloques-de-diff.ts`, en la misma carpeta |
| El aspecto de las líneas del diff | `lineas-de-diff.*`, en la misma carpeta; sus colores, `$colores-diff`, en `_variables.scss` |
| Cómo se pinta el mapa | Nada de la app: [el visualizador](visualizador.md#si-quieres-cambiar-esto-toca-aquello) |
| Los mensajes cuando no se pueden leer los datos | `core/grafo/grafo-service.ts` |
| La página base y la política de seguridad | `src/index.html` ([los huecos](plantilla.md#compilar)) |

Para verlo hay que lanzar `just build` y [volver a construir el ejemplo](plantilla.md#ver-el-ejemplo): no hay servidor de desarrollo.

## Probarla

Los tests son de Vitest, en un `.spec.ts` junto a cada fichero. Van en `just test-offline-fast`. Sueltos, desde `/human-code/lib/app`:

```bash
pnpm exec ng test --watch=false
```

Prueban la lectura de los datos y sus errores, que cada icono de la lista se dibuja, el menú, los controles, los paneles,
lo que se recuerda de las carpetas ocultas, la barra, la página, el visor y sus funciones puras, las pestañas del diálogo, el coloreado y el diff. Los de estos dos
pasan además por todos los ficheros del ejemplo: que no se pierde ni una letra al colorear, y que con las filas del diff está cada línea una vez y en orden.
Los tipos de la app los mira `ng build`, no el `tsc` de `/human-code/lib`, que sí mira los de `app/tests/`.

**El test de un componente que lleve el mapa** llama a `simularNavegador()`, de `mapa-en-jsdom.apoyo.ts`, que pone lo que a jsdom le falta. Para pulsar
en el mapa, `pulsarEnElMapa()`. **El que monta la página** vacía además `localStorage` antes y después, o un test vería las carpetas que ha ocultado otro.

Los de navegador, en `app/tests/navegador/`, abren con `file://`, en Chromium, el ejemplo metido en `plantilla.html`. Van en
`just test-offline-slow`. Sueltos, desde `/human-code/lib`, tardan unos 13 segundos:

```bash
node --test 'app/tests/navegador/*.test.ts'
```

- **Prueban la plantilla ya compilada**: tras cambiar el código hay que lanzar antes `just build`, o se prueba la de antes.
- **Hay que mirar que no sean 0**: con un patrón mal escrito, la orden acaba bien sin probar nada.
- Se escriben con `probar`, de su `apoyo.ts`, que también falla si la consola da un error o la página pide algo por la red. Con `datos` se abre la
  plantilla con ese texto en lugar del ejemplo: entonces, y al recargar, hay que llamar a `app.listo()` antes de mirar el mapa.
- **El ejemplo no tiene piezas borradas**: lo que depende de ellas se prueba con un grafo pequeño, pasado por `datos`.
- Cada test abre la página en un contexto nuevo, así que no comparten las carpetas ocultas.
- En el mapa se pulsa con `app.pulsar`, y no con `locator.click()`, por [lo mismo que en el visualizador](visualizador.md#probarlo).

## Lo que no está probado

- **Firefox, Safari, una pantalla táctil y un lector de pantalla.** Solo se prueba con Chromium. Lo que oye quien usa un lector está puesto en el diff (`data-lectura` y
  los papeles de inserción y borrado), pero no se ha escuchado.
- **Otra rama que no sea la del ejemplo**, también para el emparejado del diff.
- **El reparto de la pantalla**, con tests: los anchos y qué se desplaza.
- **Lo que se tarda**, con tests, porque depende del equipo: ni en abrir un fichero grande ni en calcular el diff. Medido a mano, un fichero de 8.000 líneas con
  una de cada ocho cambiada abre en algo más de un segundo.
- **Un navegador con `localStorage` bloqueado en sus ajustes**: en los tests solo se simula.

---
description: Decisiones del front - Material en vez de componentes propios, solo *-overrides, un servicio por diálogo, botón propio, globales g--, carpetas sNN_ de SASS, matcher para segmentos opcionales, detalle por parámetro de consulta, páginas creadas con los datos ya cargados, lo que guarda la persona va a spec.json por el back, recarga por polling sin tapar la pantalla, agente destino de solo lectura, desarrollo con ng build --watch y sin proxy, un componente singular (con tres estilos) y uno plural por artefacto, la ficha de entidad en pestañas antes que apretar las tablas de reglas, la de pantalla solo enlaza sus operaciones, en el diálogo de una ficha, la X en la cabecera fija de la ficha y las restricciones de campo en la columna de su campo, sin casilla propia
---

# Decisiones del front

## ADR-01 · Los componentes son los de Angular Material, personalizados con sus tokens

**Contexto:** la app necesita tablas, tarjetas, campos, menús y diálogos accesibles y con el mismo
aspecto en todas las pantallas.
**Decisión:** se usan los componentes de Angular Material y su aspecto se cambia con sus tokens
desde `styles/s02_vendor/material/`. En `shared/ui/componentes/` solo se crea un componente propio
si Material no tiene nada parecido o si envuelve código de Material que se repite en muchas
páginas (`mlt-tabla`).
**Alternativas descartadas:** programar los componentes propios (mucho trabajo y peor
accesibilidad); envolver cada componente de Material en uno propio (`mlt-icono` sobre `mat-icon`),
que solo esconde la API de Material sin aportar nada.
**Consecuencias:** `s04_components` queda casi vacía y `s02_vendor/material/` decide el aspecto de
la app. En las plantillas de las páginas solo aparecen `mat-icon` y `mat-progress-bar`; lo demás
llega envuelto en un `mlt-*`.

## ADR-02 · Material se personaliza solo con sus `*-overrides`

**Contexto:** hay que cambiar colores, esquinas y sombras de los componentes de Material.
**Decisión:** todo se cambia con `mat.theme-overrides` y `mat.<componente>-overrides`, con los
valores en `var(--mlt-sys-...)`. Si solo vale para una parte de la app, se llama al mismo
`*-overrides` dentro de un selector.
**Alternativas descartadas:** sobrescribir con CSS las clases internas de Material (`.mdc-*`,
`.mat-mdc-*`): cambian de una versión a otra y el estilo deja de funcionar sin avisar.
**Consecuencias:** hay un fichero por componente de Material en `s02_vendor/material/`, y la
paleta que se le da a `mat.theme` no se ve: los colores salen de `_variables.scss`.

## ADR-03 · Cada diálogo se abre solo desde su propio servicio

**Contexto:** los diálogos se abren desde muchos sitios con los mismos datos, tamaño y opciones de
accesibilidad.
**Decisión:** cada diálogo tiene un servicio `dialogo-<nombre>-service.ts` con un único `open()`,
cuyo primer argumento es una `ConfiguracionDialogo`. Nadie más inyecta `MatDialog`. Todos se pintan
dentro del marco `mlt-dialogo`.
**Alternativas descartadas:** llamar a `MatDialog.open` desde cada página, repitiendo el tamaño,
`ariaLabel`, `autoFocus` y el tipo de los datos y de la respuesta en cada llamada.
**Consecuencias:** quien abre un diálogo recibe una respuesta tipada (`Promise<boolean>` en el de
confirmar) y todos los diálogos se ven igual. Ver [Diálogos](dialogo/TEMA.md).

## ADR-04 · El botón es propio y no usa `matButton`

**Contexto:** el sistema de diseño necesita un componente de referencia con tokens de diseño,
estado privado y modificadores.
**Decisión:** el botón (`<button boton>`) tiene su propio CSS con BEM y tokens, copiando las
medidas y los estados de los botones de Material 3, pero no sus clases.
**Alternativas descartadas:** usar `matButton` como el resto de componentes de Material.
**Consecuencias:** es la excepción a ADR-01. Dentro de los diálogos de ejemplo se sigue usando
`matButton`.

## ADR-05 · Se ajusta con modificadores globales `g--`, no con `style`

**Contexto:** a veces un elemento concreto necesita otro tamaño, margen o color.
**Decisión:** se usan clases `g--` generadas con bucles desde las escalas, una propiedad cada una,
con `!important` y con versiones `@tablet`, `@desktop` y `@fulldesktop`.
**Alternativas descartadas:** el atributo `style` con `var(--mlt-sys-...)`, que es tedioso y no
permite valores responsivos; un framework solo de utilidades como Tailwind.
**Consecuencias:** las versiones responsivas tienen que ir después de las base y con `!important`,
o no hacen nada. Se usan para ajustar, no para construir componentes.

## ADR-06 · Las carpetas de SASS se llaman `s01_utilities` a `s06_global`

**Contexto:** las carpetas de `styles/` tienen que cargarse en un orden fijo.
**Decisión:** cada carpeta lleva una `s` y un número que fija su orden.
**Alternativas descartadas:** los nombres del patrón 7-1 sin número, que no dicen el orden;
empezar solo por el número (`01_utilities`), que no vale porque SASS usa el nombre de la carpeta
como espacio de nombres en `@use` y no puede empezar por número.
**Consecuencias:** las seis carpetas existen siempre, aunque alguna solo tenga su `_index.scss`.

## ADR-07 · Un segmento opcional se resuelve con un `matcher`, no con dos rutas

**Contexto:** una vista de lista y panel responde a `/requisitos` y a `/requisitos/R-05`. Con dos
`Route` que cargan la misma página, Angular destruye y vuelve a crear el componente en cada paso
de una a otra: se pierde la pestaña recordada, el scroll de la lista y cualquier estado.
**Decisión:** un único `Route` con un `matcher` (`matcherParametro`, `matcherCaso` en
`core/navegacion/matchers.ts`) que acepta cero o un segmento y lo entrega como parámetro. Con
`withComponentInputBinding` llega a la página como `input()`.
**Alternativas descartadas:** dos `Route` con la misma página, que la recrean; un `:id?` con
parámetros opcionales, que Angular no tiene.
**Consecuencias:** cambiar de elemento solo cambia el `input()` de la página, que sigue viva. Un
parámetro que desaparece llega como `undefined`.

## ADR-08 · El detalle de un diagrama va en un parámetro de consulta

**Contexto:** desde un diagrama se abre la ficha de una entidad o pantalla, y la URL tiene que
poder compartirse y volver a abrirla. El prototipo usaba un solo segmento que podía ser el
diagrama o el elemento, y había que adivinar cuál era.
**Decisión:** el segmento es siempre el diagrama (`/diagramas-entidades/<diagrama>`) y el elemento
va en un parámetro de consulta (`?entidad=Cuenta`, `?pantalla=P-03`). Cerrar el detalle quita el
parámetro y deja el mismo diagrama.
**Alternativas descartadas:** un segmento ambiguo como el del prototipo, que obliga a buscar en el
modelo qué es cada cosa; una ruta hija, más pesada para algo que se abre y se cierra encima de la
misma página.
**Consecuencias:** abrir un elemento no cambia de ruta ni de página. Si el elemento no está en el diagrama de
la URL, la página elige el primero que lo tenga.

## ADR-09 · Las páginas se crean cuando los datos ya han cargado

**Contexto:** `mlt-recurso` muestra su contenido proyectado (`<ng-content>`) solo cuando el recurso
ha cargado, pero lo proyectado se **crea** siempre, también mientras carga o si falla. El
`<router-outlet>` dentro de `mlt-recurso` activaba la página, y ésta leía datos que aún no
existían: error en consola en cada carga directa de una URL.
**Decisión:** el marco envuelve lo que necesita los datos (el `<router-outlet>` y el menú) en un
`@if` sobre ellos, dentro de `mlt-recurso`, que sigue enseñando la barra de carga y los errores.
**Alternativas descartadas:** que cada página tolere datos nulos, que llena el código de
comprobaciones en todas partes.
**Consecuencias:** una página puede leer `SpecService.m` sin comprobar nada. Cualquier componente
proyectado en un `mlt-recurso` que lea los datos al crearse debe ir dentro de un `@if` así.

## ADR-10 · Lo que guarda la persona va a `spec.json` por el back, no a `localStorage`

**Contexto:** el revisado, las decisiones de los pendientes y las posiciones de los diagramas son
de la persona y tienen que verlos también el agente y otro navegador. El prototipo los guardaba en
`localStorage` y un botón «Exportar spec.json» los volcaba al fichero a mano.
**Decisión:** el front no usa `localStorage` ni exporta nada. `RevisionService`,
`PendienteService` y `PosicionesService` parten de la `vista` de `spec.json` y mandan cada cambio
con `VistaApi.guardar` (`PATCH /api/vista`, ver [API](../comun/api.md)). El cambio se ve al
momento en local; si el back lo rechaza, revisado y pendientes vuelven a lo anterior (solo esa
clave) y sale un aviso con los mensajes del back (`mensajesError`). Con la `version` que
devuelve el back se llama a `SpecService.anotarVersion`, para que el polling no recargue por una
escritura propia (ADR-11).
**Alternativas descartadas:**
- Seguir con `localStorage` y exportar: el agente no ve lo que revisa la persona y se pierde al
  cambiar de navegador (ADR-02 de [back/ADR.md](../back/ADR.md)).
- Migrar a `spec.json` lo que la persona tuviera ya en `localStorage`: es una app local en
  construcción, y no merece el código; lo que hubiera allí no se lee.
- Esperar a la respuesta del back antes de enseñar el cambio: cada clic tardaría lo que tarde el
  guardado.
**Consecuencias:**
- La fecha de una marca de revisado la pone el back; hasta que llega en la siguiente recarga, el
  front enseña la de hoy como provisional.
- Las posiciones se mandan una vez por gesto (al soltar la caja), sin debounce, en una cola que
  guarda en orden, y si el guardado falla solo se avisa: las cajas se quedan donde la persona las
  puso, para no devolverlas de golpe a otro sitio.
- Cuando se recarga `spec.json`, el estado local se recalcula desde la `vista` recibida, así que
  lo que el back no llegó a guardar se pierde.

## ADR-11 · El front se actualiza por polling de la versión, sin tapar la pantalla ni recargar por lo propio

**Contexto:** el agente cambia `spec.json` mientras la persona lo mira, y tiene que verlo sin
perder dónde estaba: la página abierta, el scroll y un diálogo a medio escribir. Que el front se
entere por polling de una versión ya está decidido en ADR-01 de [back/ADR.md](../back/ADR.md);
queda cómo recargar.
**Decisión:** `SpecService` consulta `GET /api/spec/version` al crearse y cada 2 s, y si la versión
cambia o la última carga falló vuelve a leer `spec.json` con `reload()` del `httpResource`. La
recarga no destruye nada:
- `modelo` conserva el último modelo bueno mientras carga o si una recarga falla.
- `mlt-recurso` solo enseña la barra de carga y los errores mientras no ha tenido ningún valor
  (ADR-09 sigue valiendo: es la primera carga).
- Las páginas, el menú y los servicios con estado de la persona se recalculan desde el modelo
  nuevo, no se recrean.
- Una escritura propia no provoca recarga: se anota la versión que devuelve el back (ADR-10).
- La primera versión que se conoce solo dice cómo estaba el fichero al preguntar, no cuándo se
  cargó el JSON; por eso, con ella, se hace una única recarga de línea base, que sale ya con esa
  versión conocida. Cuesta una petición más de `spec.json` al abrir la página.
**Alternativas descartadas:**
- Dejar que `mlt-recurso` enseñe la barra en cada recarga: destruía el menú y el `<router-outlet>`,
  y con ellos la página en la que estaba la persona.
- Recargar la página entera: pierde el estado de lo que se estaba haciendo.
- Fiarse de la primera carga y de la primera versión como si fueran de a la vez: un cambio entre
  una y otra no se vería nunca.
**Consecuencias:** el front tarda hasta 2 s en ver un cambio y reintenta solo si el back estaba
parado. Ver
[Cómo se entera el front de los cambios](../comun/arquitectura.md).

## ADR-12 · El diálogo de petición enseña el agente destino, no lo pide

**Contexto:** el prototipo pedía en cada petición el panel de herdr del agente y lo recordaba en
`localStorage`. Hoy lo recibe el back al arrancar (`--panel`, lo pasa Claude con `start`; es opcional), y es
el único destino de `POST /api/Peticion`.
**Decisión:** `DialogoPeticion` enseña en solo lectura el panel («Agente») que `PeticionService`
lee con `GET /api/Agente` cuando se abre el diálogo, y el cuerpo del POST es solo `{ mensaje }`.
El front no lo recuerda ni lo escribe. Un 409 (el agente espera un permiso, o el servidor se
arrancó sin panel) o un 502 (herdr falla) se enseñan en el diálogo con el mensaje del back, que se
queda abierto.
**Alternativas descartadas:**
- Mantener el campo editable y mandarlo en el cuerpo: dos sitios con la verdad y la posibilidad de
  mandar a un panel que no es el del arranque, que el back ya no admite.
- Leerlo al arrancar la app: una petición más que casi nunca se usa; el panel se lee al abrir el
  diálogo.
**Consecuencias:** si el back no responde, el diálogo enseña «—» y el error. `GET /api/Agente` no
pregunta a herdr, así que no dice si el panel existe: eso lo comprueba el servidor al arrancar con
`--panel`, y el POST descubre si el agente ya no está.

## ADR-13 · El front se desarrolla con `ng build --watch` y el back sirviéndolo, no con `ng serve`

**Contexto:** el back pone el token de la API en el `index.html` que sirve y rechaza con 403 un
`Host` u `Origin` que no sean los suyos (ver [API](../comun/api.md)). Con `ng serve` la página
viene de otro puerto y no tiene token.
**Decisión:** el build sale en `back/public` (`outputPath` de `front/angular.json`) y el desarrollo
son dos procesos: el back arrancado y `pnpm start` (`ng build --watch --configuration
development`). El back lee el `index.html` en cada petición, así que basta recargar el navegador.
**Alternativas descartadas:**
- `ng serve` con proxy a `/api`: dos puertos y dos procesos, y el proxy tendría que inventar el
  token y reescribir `Host` y `Origin`, es decir, saltarse justo lo que protege la API.
- Mantener un mock de `spec.json` en `front/public/api`: un front que no ve el back real, con una
  `vista` que no se guarda y sin polling.
**Consecuencias:** no hay environments ni proxy; el front llama siempre a `/api` del mismo origen.
Para trabajar en el front hay que tener un `spec.json` y un panel de herdr con el back arrancado.

## ADR-14 · Cada tipo de artefacto tiene un componente singular, con tres estilos, y uno plural

**Contexto:** la especificación tiene muchos tipos de artefacto que salen en varios sitios: enteros,
mencionados dentro de otro con su nombre o solo con su código. Cada uno tiene sus datos y necesita su
forma (las reglas, en tablas), y cada sitio los pintaba a su manera.
**Decisión:** para cada tipo hay un componente que enseña uno (`mlt-validacion`) y otro que enseña
varios (`mlt-validaciones`). El singular tiene tres estilos: `completo` (todo), `resumido` (un chip
con el nombre o el código y el texto recortado, que lleva a él; sin check) y, si el tipo tiene
código, `solo-codigo` (el chip `R-01`: un clic abre la ventana emergente y un doble clic va a él).
Al mencionar un artefacto dentro de otro, donde solo va el código se usa `solo-codigo` y donde va
el nombre o es un dato aparte, `resumido`; dentro de una frase, un nombre se queda como texto. La
ventana emergente enseña el `completo` donde es pequeño (reglas, requisito, escenario y pendiente);
la del caso de uso y la de la pantalla tienen un resumen propio. Lo común
va en las clases base `Artefacto<T, E>` (donde `E` son los estilos que admite el tipo) y
`Artefactos<T>` de `shared/common/artefacto/`, y el chip del `resumido` en `mlt-chip-resumido`. El
`solo-codigo` lo pinta `mlt-ref`, que es también lo que usan los textos y las listas de códigos.
**Alternativas descartadas:**
- Un componente que pinte todos los tipos de regla (`mlt-reglas`) o un `mlt-artefacto` genérico:
  mezcla los tipos con `if`, y en cada sitio solo hacen falta dos o tres etiquetas concretas.
- Un atributo `estilo` con valores de negocio en `mlt-tabla`: `shared/ui` pasaría a conocer la app.
- Colorear por tipo desde fuera de `mlt-tabla`: el color del tipo va en lo que pinta su componente.
- Las mismas columnas para todos los tipos de regla: cada uno tiene datos distintos.
- Que el plural pinte su título, con un `sinTitulo` para quitarlo: lo pone quien lo usa.
- Inputs con el nombre de cada tipo (`[regla]`): la clase base no podría declararlos.
- `resumido` como una línea con check: dentro de otro artefacto hace falta algo que quepa y lleve a él.
- Solo el chip de código, o código y nombre en todas partes: o se pierde el nombre donde hace
  falta, o los textos y las listas de códigos se llenan. Por lo mismo, los nombres que van dentro
  de una frase no se convierten en enlaces.
- El mismo tono (acento u oscuro) para todos los chips `resumido`: se pierde el color del tipo.
- La ventana emergente siempre con el `completo`: la ficha de un caso de uso o de una pantalla no
  cabe.
- Un singular que envuelva a otro componente con la ficha: serían tres componentes por tipo.
- Sustituir `mlt-ref` por el singular en todas partes: habría que buscar cada código en el modelo
  solo para pintarlo igual.
**Consecuencias:** un tipo nuevo son dos componentes con su plantilla, aunque se parezcan a los de
otro, y su `resumido` usa `mlt-chip-resumido`. Los tipos están en
[Artefactos](artefacto.md#los-tipos).

## ADR-15 · La ficha de entidad pone los datos y las operaciones en pestañas

**Contexto:** la ficha de entidad tiene datos y operaciones, y dentro van tablas de reglas que
necesitan todo el ancho de la ficha.
**Decisión:** dos pestañas, una para los datos y otra para las operaciones. Las tablas siguen siendo
tablas.
**Alternativas descartadas:**
- Dos paneles lado a lado, aunque solo en fichas muy anchas: todo quedaba muy estrecho.
- Las operaciones debajo de los datos: quedaban muy abajo y había que desplazarse hasta ellas.
- `overflow-wrap: anywhere` en las celdas para que encojan: partía las palabras a media letra.
**Consecuencias:** no se ven a la vez los datos y las operaciones. Si una tabla no cabe, se desplaza
en horizontal. Ver [Las tablas de reglas piden ancho](artefacto.md#las-tablas-de-reglas-piden-ancho).

## ADR-16 · En el diálogo de una ficha, la X va en la cabecera de la ficha y solo se desplaza el cuerpo

**Contexto:** las fichas de entidad y de pantalla se ven como página y también en un diálogo, desde
los diagramas, donde no caben enteras. Desde cualquier punto hay que poder cerrar y saber qué se
está mirando, sin que la × tape el contenido, y la ficha ya trae su propio título.
**Decisión:** la ficha separa su cabecera (check, código y nombre) de su cuerpo, y solo se desplaza
el cuerpo. El diálogo no pinta la cabecera de `mlt-dialogo` (`sinCabecera`) y proyecta la × en el
hueco `[acciones-cabecera]` de la cabecera de la ficha.
**Alternativas descartadas:**
- Desplazar la ficha entera con la × de `mlt-dialogo` superpuesta: la × flota sobre el contenido.
- Una cabecera *sticky* con la × superpuesta: la barra de desplazamiento pasa por detrás de la
  cabecera y la × sigue siendo una capa encima del contenido.
- Que la × se vaya con el scroll, o una barra solo para la ×: lo que tiene que quedarse arriba es
  la cabecera de la ficha, que dice qué se está mirando, con la × en ella.
**Consecuencias:** `mlt-entidad` y `mlt-pantalla` tienen un hueco que como página queda vacío, y un
diálogo con `sinCabecera` tiene que poner su forma de cerrar. Ver
[La cabecera y el cuerpo de las fichas](artefacto.md#la-cabecera-y-el-cuerpo-de-las-fichas) y
[Diálogos](dialogo/TEMA.md).

## ADR-17 · La ficha de pantalla solo enlaza sus operaciones, sin pestañas

**Contexto:** la ficha de pantalla repetía en una pestaña cada operación entera, con sus
validaciones y reglas, que ya están en la ficha de su entidad.
**Decisión:** una sola vista. El boceto va suelto, sin panel, y a su derecha el enlace «Entidad ›
Operación» de cada una y los casos de uso; las reglas de la pantalla, debajo a todo el ancho.
**Alternativas descartadas:**
- Las operaciones completas en su pestaña: es información repetida.
- Un panel con las entidades que usa la pantalla: son las que ya nombran las operaciones.
- El boceto dentro de un panel: el boceto ya parece un panel.
- Juntar entidades y operaciones agrupando por entidad: se deja de leer «Entidad › Operación».
- Los casos de uso encima del boceto o al final: o lo bajan o quedan lejos.
**Consecuencias:** una entidad que la pantalla solo enseña, sin ninguna operación suya, no sale.
Cuándo se lanza cada operación no se ve: solo va en el `data-ask`, para las peticiones.


## ADR-18 · Las restricciones de campo se ven y se revisan con su campo, sin casilla propia

**Contexto:** las `RES` con `campo:` salían en la lista de restricciones de la entidad y en
`/reglas/RES`, lejos del campo al que restringen, cada una con su casilla de revisado.
**Decisión:** salen en la columna «Restricciones» de la tabla de campos, como una frase; el mensaje y
los ejemplos, en la ventana emergente de referencias. No tienen clave ni casilla: se revisan con la
entidad y su contenido entra en la huella de la entidad. `/reglas/RES` y el panel «Reglas» de la
ficha solo listan las de entidad, y el enlace a una de campo lleva a su fila en la entidad (la
página `/reglas/<id>` de una de campo redirige allí).
**Alternativas descartadas:**
- Dibujarlas enteras bajo la fila del campo: la tabla se hace muy larga.
- Darles casilla propia: la restricción se revisa con el campo, y el avance de `/reglas/RES` dejaría
  de coincidir con su lista.
- Un componente nuevo para la frase, o `mlt-restriccion` con estilo `resumido`: el chip de `mlt-ref`
  ya abre la ventana emergente y su doble clic ya va al artefacto; bastó darle un input `texto`
  para decir la frase en vez del código.
**Consecuencias:** un cambio en una restricción de campo vuelve a marcar la entidad como cambiada;
una de entidad, que sigue siendo hija de la entidad con su propia clave, no. Cada `RES` de campo solo
se ve en su entidad, no en `/reglas/RES`. Ver
[La tabla de campos](artefacto.md#la-tabla-de-campos-y-las-restricciones-de-campo).

---
description: Rediseño de la parte central de human-code - se abandona el mapa isométrico (la ciudad de edificios) y su visualizador, y en su lugar va un árbol de carpetas y ficheros con las relaciones marcadas con flechas de color, y el código con su diff siempre a la derecha, dentro de la pantalla.
sources:
  - resource: diseno.md
  - resource: diseno/3-app.md
---

# human-code: un árbol en lugar de la ciudad isométrica

La parte central de human-code cambia entera. **Se abandona el diseño isométrico de edificios y se borra el visualizador que lo pinta.** En su lugar va un árbol de carpetas y ficheros, y a su derecha, siempre a la vista, el código con su diff, que deja de salir en un diálogo.

## Intención

El mapa isométrico está construido y funciona, pero al usarlo estorba. Abrir carpetas y edificios para llegar a algo despista, y se echa de menos el árbol de ficheros, que ya se sabe leer. El mapa, además, hay que aprenderlo.

Lo que sí funciona se conserva: que la IA diga qué mirar, los filtros de la derecha y poder ocultar carpetas.

Lo único que un árbol normal no da son las **relaciones**: quién usa a quién. Este diseño es un árbol con eso añadido, sin llenarlo de líneas ni de colores. Al acabar, la persona recorre la rama en un árbol que se queda quieto, ve de qué depende lo que mira y lee el código al lado, sin abrir ni cerrar nada.

## Contexto

### Cómo está ahora

- El JSON, el visualizador y la app están hechos ([tareas-1](tareas-1-grafo-json.md), [tareas-2](tareas-2-visualizador.md) y [tareas-3](tareas-3-app.md), aplicados). El [escáner](tareas-4-escaner.md) está sin aplicar.
- El código se abre en un diálogo al pulsar por segunda vez un edificio. Tiene pestañas, diff con lo igual plegado y un botón «Cambios / Completo».
- En la app, solo `features/mapa/componentes/visor/` y los tests de navegador importan `human-code/lib/visualizador/`.

### Qué se aprovecha

Rutas desde `human-code/lib/app/src/app/`:

| Qué | Dónde | Qué le pasa |
|---|---|---|
| Diff y coloreado | `features/mapa/componentes/codigo/` | Se aprovecha: no depende del mapa ni del diálogo. Cambian sus colores |
| Pestañas de una pieza | `features/mapa/dialogos/codigo/pestanas-de-codigo.ts` | Tal cual |
| Interfaz con sus implementaciones | `features/mapa/componentes/visor/fundir.ts` | Tal cual |
| Carpetas ocultas | `core/carpetas-ocultas/`, `panel-carpetas` | Tal cual |
| Paneles de estado, flechas y Java | `features/mapa/componentes/panel-*` | Casi tal cual. La muestra de color de «Estado» usa `BORDE`, del visualizador |
| Árbol de Material con teclado | `shared/ui/componentes/arbol-checks/` | Sirve de base: le faltan selección, iconos y marcas |
| Estado de lo que se ve, clics y números de la barra | `estado-mapa.ts`, `responder.ts`, `resumen-mapa.ts`, `pasar-a-otro-grafo.ts` | Se adaptan: llevan cosas de cámara y dibujo |
| El diálogo de código | `features/mapa/dialogos/codigo/dialogo-codigo.*` | Se convierte en panel. Hoy lo calcula todo una vez al abrirse, y tendrá que reaccionar a la selección |

### Lo que da el JSON

**El formato no cambia.**

- Un paso ya trae su frase y sus líneas (`codigo`). En el ejemplo las tienen todos.
- Un aviso de «Qué mirar» **puede** traer unas líneas (`codigo`, un solo rango), pero ninguno de los tres del ejemplo las trae. Hay que añadirlas a los datos de `human-code/example/` (`vistas.json` y `grafo.json`, que tienen que coincidir).
- Una relación dice qué pieza usa a cuál, no en qué línea.
- Un componente se reconoce por el `tipo` de su pieza (`pagina`, `dialogo`, `componente`). Una interfaz, por sus relaciones `implementa`.
- Los colores de los estados van en el JSON y están pensados para fondo oscuro.

### Los dibujos

Están hechos con datos de la rama 23. **Donde un dibujo y este texto no coincidan, manda el texto.**

| Dibujo | Qué mirar |
|---|---|
| [flechas.png](diseno-arbol/flechas.png) | La **6**: la flecha de color junto al icono. Cada diseño enseña el mismo árbol en dos momentos; en la app hay uno solo. Los colores elegidos son otros, y las pestañas de arriba no entran |
| [revisado.png](diseno-arbol/revisado.png) | La **2**: lo revisado se apaga. El ✓ va en verde, y el botón es una casilla «Revisado» |
| [recorridos.png](diseno-arbol/recorridos.png) | La **1A**: la lista encima del árbol. El botón «Solo los trozos» no va ahí |
| [todo-seguido.png](diseno-arbol/todo-seguido.png) | **Lo definitivo** de un recorrido: «Paso a paso» y la ventana «Todo seguido» |

Ningún dibujo lleva el menú de la izquierda ni los filtros de la derecha, que siguen estando.

## La pantalla

```
┌──────────┬──────────────────────┬──────────────────────────┬──────────┐
│ Menú     │ Recorrido (si hay)   │ Pestañas        Revisado │ Filtros  │
│          ├──────────────────────┤                          │          │
│          │ Árbol                │ Código                   │          │
├──────────┴──────────────────────┴──────────────────────────┴──────────┤
│ Barra de estado                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

Las cuatro columnas son **fijas**: no se pliegan ni se arrastran. Todo va en claro, también el código.

## El árbol

Hay **un solo árbol**, el de cómo queda el código ahora, con los cambios señalados. No se reordena, y una carpeta solo se abre o se cierra si lo hace la persona o si elige un recorrido, un paso o una pantalla.

### Una fila

De izquierda a derecha: abrir o cerrar, número del paso, flecha, icono, nombre y, al final, las líneas cambiadas en gris (`+87`) o, en una carpeta, cuántos quedan por revisar. Nada más, para no volver a llenarlo.

- **El icono dice qué es**: carpeta, componente de Angular, interfaz con sus implementaciones u otro fichero.
- **El color del icono dice el estado, y solo eso**: nuevo, cambiado, receta repetida, sin cambios o borrado. Una carpeta lleva el que resume lo que tiene dentro: nueva si todo lo es, sin cambios si nada ha cambiado y, si no, cambiada.
- **Lo borrado** sale en su sitio, en rojo y tachado.
- Un componente (ts, html y scss) es una sola fila. Una interfaz y sus implementaciones, también, salvo que se marque el filtro «Implementaciones».

Al abrir la página, **lo que no ha cambiado no sale** hasta marcar «Sin cambios» en los filtros.

### Las relaciones

Al seleccionar una carpeta o un fichero, lo relacionado con él lleva una flecha **pegada a la izquierda de su icono**, donde ya está mirando el ojo:

| Flecha | Color | Significa |
|---|---|---|
| `→` hacia el icono | Verde | Lo seleccionado lo usa |
| `←` desde el icono | Morado, tirando a violeta | Usa a lo seleccionado |
| `↔` | Mitad y mitad | Las dos cosas |

- **Manda el color**: en una página llena de flechas, la que va al revés no se encontraría. La dirección está para recordar qué significa cada color.
- **Una carpeta cerrada lleva la flecha de lo que tiene dentro, y no se abre sola.** Al abrirla, la flecha pasa a sus hijos.
- Las relaciones de una carpeta son las de todo lo que lleva dentro con lo de fuera.
- El hueco de la flecha está siempre reservado: al seleccionar no se mueve nada.
- Los filtros «Lo que usa» y «Quién lo usa» llevan el color de su flecha y hacen de leyenda. Al abrir, los dos están marcados.

Los colores de las flechas no pueden parecerse a los de los estados. De partida, `#15924f` y `#8b2fd6`.

### La chincheta

- **Sin chincheta**, las flechas son las de lo seleccionado, y cambian con ello.
- **Con chincheta (📌)**, se quedan en lo fijado aunque se seleccione otra cosa. Su fila enseña la 📌, y el código de la derecha sí sigue a la selección.
- **Al quitarla**, pasan a ser las de lo seleccionado en ese momento.
- Solo hay una a la vez.

## El código

Está siempre a la derecha y enseña lo seleccionado. **No hay diálogo de código.**

- **Una pestaña por fichero**: los de un componente (ts, html, scss), o la interfaz y sus implementaciones.
- **«Solo lo que cambia» o «Fichero entero»**, junto a las pestañas. Es el conmutador que ya hay, y solo afecta a ese fichero. «Solo lo que cambia» es el diff de ahora: línea sobre línea, con lo igual plegado.
- **Un fichero nuevo** sale entero y sin conmutador, como ahora.
- **Uno sin cambios** no enseña código: dice que no se ha modificado nada y, al lado, lleva un enlace para verlo entero.
- **Casilla «Revisado»**, arriba.

## Los recorridos

«Qué mirar» y seguir una petición son **lo mismo**: una lista de sitios del código, cada uno con su frase. Todos se eligen en el menú y se ven igual.

| Entrada del menú | De dónde sale | Qué lleva cada elemento |
|---|---|---|
| Qué mirar | `avisos` | Título, explicación y, si las trae, sus líneas |
| Arquitectura y recorridos («Filtrar municipios») | `vistas` con `pasos` | Frase y líneas |
| Pantallas («Municipios») | `vistas` del grupo `pantalla` | Todos sus ficheros, sin líneas: esa información no está |

La lista va **encima del árbol** y se puede plegar. El número de cada elemento sale también en su fila del árbol, o en la carpeta cerrada que lo contiene, a la vez que las flechas.

Arriba de la lista se elige cómo verlo:

- **Paso a paso**: al pulsar un elemento se selecciona su fichero, y a la derecha sale su código con las líneas marcadas en ocre.
- **Todo seguido**: se abre una **ventana por encima** con los trozos de código de todos los pasos, uno debajo de otro, cada uno con su número, su frase, su fichero y su línea en ocre. Es una ventana porque lo que enseña no es de ningún fichero, y en el panel del código despistaría.

Son dos controles distintos del conmutador del fichero, y no se mezclan.

## Revisado

- Lo revisado se apaga en el árbol y lleva un **✓ verde**. Cada carpeta dice cuántos le quedan, y arriba del árbol sale el total: «12 de 80 revisados». Solo cuenta lo que ha cambiado.
- Se recuerda en el navegador. **Si el fichero cambia después** y se genera otra vez la página, vuelve a salir pendiente.

## Lo que desaparece

- **`human-code/lib/visualizador/` entera**, con sus tests: edificios, alturas, colocación, trazado de flechas, rótulos y cámara.
- El panel «Altura de los edificios» y el de «Versión» (Antes / Después).
- En la barra de estado, «Ver todo» y la altura total.
- El diálogo de código.

Al borrar el visualizador hay que tocar también `human-code/lib/tsconfig.json`, `package.json` (`esbuild` se queda sin uso), `scripts/test-offline-slow.sh`, que exige que haya tests de navegador suyos, y los de la app, que pulsan en el SVG. Con cada cambio de la app se vuelve a compilar `plantilla.html`.

## Fases

Las tareas se escriben en otra sesión. Están aceptadas estas cinco fases, y la app funciona al acabar cada una:

1. **El árbol sustituye al mapa** y se borra el visualizador. El código sigue en su diálogo.
2. **Flechas y chincheta.**
3. **El código en la pantalla**, y fuera el diálogo.
4. **Recorridos**, «Qué mirar», pantallas y la ventana «Todo seguido».
5. **Revisado.**

## Decisiones

Las ha tomado o aceptado la persona:

1. Se abandona el mapa isométrico y se borra su visualizador. El centro es un árbol de carpetas y ficheros. **Candidata a ADR** (`agents_wiki/human-code/ADR.md`).
2. El color del icono es el estado y no se usa para nada más en la fila. Lo borrado, en rojo y tachado.
3. Las relaciones son flechas de color a la izquierda del icono, sin líneas entre filas. **Candidata a ADR.**
4. Una carpeta relacionada se marca, pero no se abre sola.
5. Una sola chincheta, que fija las relaciones.
6. El árbol enseña solo cómo queda ahora, con los cambios. No hay «Antes / Después».
7. El código va siempre a la derecha, en la propia pantalla, con pestañas. Fondo claro.
8. Cuatro columnas fijas.
9. Al abrir no sale lo que no ha cambiado. Al ver un fichero sin cambios, un texto lo dice y un enlace enseña el código.
10. «Qué mirar» y las peticiones son lo mismo: una lista plegable encima del árbol, con la línea en ocre. **Candidata a ADR.**
11. «Todo seguido» es una ventana, no una forma de ver el panel del código.
12. Las pantallas llevan la misma lista, con todos sus ficheros y sin líneas.
13. Lo revisado se apaga, con ✓ verde y casilla «Revisado». Se recuerda y caduca si el fichero cambia.
14. Las dos flechas están activas al abrir.
15. No se tocan el formato del JSON ni el escáner, y este cambio va **antes** que [tareas-4](tareas-4-escaner.md).

## Documentación

Lo que habrá que actualizar en la wiki al aplicarlo, con el skill `k-wiki`:

| Página | Qué cambia |
|---|---|
| `human-code/visualizador.md` | Se borra |
| `human-code/app.md` | Se rehace casi entera: el árbol, las flechas, el panel del código, los recorridos y lo revisado |
| `human-code/glosario.md` | «Mapa» desaparece. Entran «chincheta» y «recorrido» |
| `human-code/grafo.md` y `plantilla.md` | Lo que nombren del mapa o del visualizador |
| `index.md` | El resumen de human-code, sus páginas y la fila de `just test-offline-slow` |
| `human-code/ADR.md` | Lo de abajo |

En `ADR.md`:

- **Se quitan ADR-04, ADR-05 y ADR-06**, que son del mapa. Sus números no se reutilizan, como el 07.
- **Se reescribe ADR-03**: el color es el estado, también en una carpeta, y nada más en la fila usa esos colores. Desaparece la altura.
- **Se retocan ADR-10** («Qué mirar» entra en el menú y desaparece «Versión») **y ADR-11** («una sola fila» en lugar de «un solo edificio»).
- **Nuevos**, con el número que toque:

> **El centro es un árbol de carpetas, no un mapa**
> **Contexto:** quien revisa una rama ya sabe leer un árbol de ficheros. Hubo un mapa isométrico con un edificio por fichero, completo y funcionando, y al usarlo despistaba.
> **Decisión:** un solo árbol, que no se reordena ni se abre solo, con el código siempre al lado.
> **Alternativas descartadas:** *el mapa isométrico*: hay que aprenderlo, y abrir y cerrar cosas distrae de lo que se busca. *El código en un diálogo*: tapa el árbol.
> **Consecuencias:** la pantalla tiene cuatro columnas, y en una estrecha el código tiene poco sitio.

> **Las relaciones son flechas de color junto al icono**
> **Contexto:** un árbol no dice quién usa a quién, y la vista está puesta en los nombres.
> **Decisión:** lo relacionado con lo elegido lleva una flecha a la izquierda de su icono, de un color si lo usa y de otro si es usado. Una carpeta cerrada lleva la de lo que tiene dentro.
> **Alternativas descartadas:** *líneas entre filas*: con diez relaciones ya son una maraña. *Colorear la fila entera*: demasiado color, y se confunde con el estado. *Distinguirlas solo por la dirección*: entre muchas, la contraria no se encuentra.
> **Consecuencias:** los colores de las flechas no pueden parecerse a los de los estados.

> **Todo lo que se recorre tiene la misma forma**
> **Contexto:** lo que la IA dice que se mire y el camino de una petición son listas de sitios con una frase.
> **Decisión:** se eligen en el mismo menú y se ven igual: una lista encima del árbol y, aparte, una ventana con todos los trozos seguidos.
> **Alternativas descartadas:** *una línea de paradas*: sugiere un orden que «Qué mirar» no tiene, y solo caben nombres de fichero. *Los trozos seguidos en el panel del código*: son de muchos ficheros, y despista.
> **Consecuencias:** un recorrido nuevo no necesita pantalla propia.

## Dudas pendientes

Nadie ha decidido esto. Va con lo que se recomienda, para confirmarlo antes de escribir las tareas:

1. **Relaciones con ficheros que no salen.** Como al abrir no sale lo que no ha cambiado, sus flechas tampoco, y puede parecer que no hay relación. *Recomendado:* decirlo encima del árbol, «y 3 sin cambios que no se ven», con un enlace que marque el filtro.
2. **Un paso o un fichero de pantalla sin cambios.** *Recomendado:* que salga siempre en la lista y que, al pulsarlo, se vea su código y su fila, aunque el filtro lo quite.
3. **Listas de pantalla largas** (de 13 a 30). *Recomendado:* que la lista tenga un alto máximo y se desplace por dentro. Orden: la página, sus zonas y el resto.
4. **«Todo seguido» donde no hay líneas.** *Recomendado:* no ofrecerlo en las pantallas; en «Qué mirar», un aviso sin líneas sale solo con su texto.
5. **El código de un fichero borrado.** *Recomendado:* el de antes, entero y tachado.
6. **Qué sale a la derecha con una carpeta seleccionada, o sin nada.** *Recomendado:* un texto corto que lo diga.
7. **Los colores del JSON**, pensados para fondo oscuro. *Recomendado:* cambiar sus valores en el ejemplo, que no es cambiar el formato, y anotarlo para el escáner.
8. **Qué se marca como revisado.** *Recomendado:* la fila entera, con todos sus ficheros, y no cada pestaña. Guardado por proyecto y rama.
9. **Pestañas con una chincheta en cada una.** La persona lo dijo como posibilidad. *Recomendado:* dejarlo para más adelante.

## Discrepancias con los planes anteriores

- **[diseno.md](diseno.md)**: dejan de valer las decisiones 1 (el centro es el mapa), 5, 6 y 18 (edificios, superficies y colocación), 14 (Antes / Después) y 27 (abrir sin flechas), y la parte de la altura de la 4. De la 8 queda abrir y cerrar. La 31 cambia: lo borrado se ve siempre.
- **[2-visualizador.md](diseno/2-visualizador.md)**: se abandona entero.
- **[3-app.md](diseno/3-app.md)**: cambian la pantalla, el visor y las decisiones 5 (diálogo), 9 (segundo clic) y 10. «Qué mirar», que estaba fuera de alcance, entra.
- **[tareas-4-escaner.md](tareas-4-escaner.md)**: habla del mapa en la pregunta del instalador, las capturas, el README y el skill. Hay que repasarlo antes de aplicarlo, y el skill tendrá que pedir las líneas de cada aviso.

## Descartado

- **Mejorar el mapa** (franjas de color en las carpetas): el problema es tener que abrir y agrandar cosas.
- **Flechas dibujadas en el margen** entre filas del árbol: horribles, en palabras de la persona.
- **Dos árboles unidos con cables**, **el árbol en medio de dos listas** y **relaciones como ramas del árbol**: la persona prefirió un árbol normal con marcas.
- **Colorear el fondo de las filas relacionadas**: tanto color abruma.
- **Dos columnas de marcas a la izquierda**: la marca queda lejos del nombre.
- **Flechas de un solo color**, finas, o llenas y huecas: entre muchas no se encuentra la contraria.
- **Varias chinchetas a la vez**: no tiene sentido más de una.
- **Recoger lo no relacionado al fijar**, y **marcar la cadena de dependencias a varios saltos**: la persona las descartó con las demás propuestas llenas de color.
- **«Qué mirar» como nota sobre el código, entre las líneas o dentro del árbol**, y **la línea de paradas**: se eligió la lista.
- **Lo revisado con casillas en cada fila, con barras o haciéndolo desaparecer**: se eligió apagarlo.
- **Esconder las flechas durante un recorrido** y **saltar a un fichero desde «Todo seguido»**: se ofrecieron y no se eligieron.
- **Columnas plegables, o los filtros debajo del menú**: se eligió todo fijo.

## Fuera de alcance

- Ver, al pasar por una flecha, la línea donde se usa: más adelante, porque el JSON no la trae.
- El formato del JSON y el escáner.
- Las tareas, que se escriben en otra sesión a partir de este plan.

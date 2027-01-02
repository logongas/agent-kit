---
description: Tareas para cambiar la parte central de human-code - el árbol de carpetas y ficheros en lugar del mapa isométrico, las flechas de relaciones con su chincheta, el código siempre a la derecha, los recorridos y lo revisado. En cinco fases.
sources:
  - resource: diseno-arbol.md
---

# Tareas · El árbol en lugar del mapa

Sustituir en `human-code/lib/app/` el mapa isométrico por un árbol con el código al lado, y borrar `human-code/lib/visualizador/`. Se aplica **antes** que [tareas-4-escaner.md](tareas-4-escaner.md).

## Intención

La de [diseno-arbol.md](diseno-arbol.md#intención): el mapa funciona, pero al usarlo estorba. Hay que abrir cosas para llegar a algo, y hay que aprenderlo. Se cambia por lo que todo el mundo sabe leer, un árbol de ficheros, y se le añade lo único que le falta: quién usa a quién.

Al acabar, la persona recorre la rama en un árbol que no se llena de líneas ni de colores, lee el código al lado sin abrir ni cerrar nada, sigue un recorrido paso a paso y sabe qué le queda por revisar.

## Contexto

- **Qué hace cada cosa** lo dice [diseno-arbol.md](diseno-arbol.md). Lo que este plan decide de otra forma está en [Discrepancias](#discrepancias-con-los-planes-anteriores), y **ahí manda este plan**.
- **Cómo está hecha la app hoy**: `/agents_wiki/human-code/app.md`.
- En este plan, `APP` es `human-code/lib/app/src/app` y `VISOR`, `APP/features/mapa/componentes/visor`.

### Lo que se ha visto en el código

- **Solo `VISOR` importa el visualizador**: `visor.ts`, `tipos.ts`, `estado-mapa.ts`, `responder.ts`, `resumen-mapa.ts`, `borde-estado.ts` y dos de sus tests. Fuera del código de la app, solo `app/tests/navegador/apoyo.ts` (`puntoLibre`).
- **No hay en la app ninguna función de relaciones**, ni del estado de una carpeta: estaban dentro del visualizador. De allí conviene leer, antes de borrarlo, `flechas.ts` (`flechasDeGrupos` y `subir`, que lleva algo a su primera carpeta cerrada).
- `crearArbol` (`human-code/lib/grafo/arbol.ts`) da `salen(id)` y `entran(id)` solo de piezas; de una carpeta, nada. Sus `hijos` van por `id`, con carpetas y ficheros mezclados.
- `arbol-checks` ya resuelve con `mat-tree` el teclado y lo desplegado, pero cada fila es un check. Lo usa solo `panel-carpetas`.
- `GrupoRadios` solo lo usan los paneles de versión y de altura: al quitarlos se queda sin uso. El icono `fit_screen`, igual.
- **Las líneas de un paso no se usan hoy en ningún sitio.** `Codigo` es `{fichero, desde, hasta, marca?}`; en el ejemplo casi siempre es una sola línea.
- **El fichero de las líneas no siempre es de la pieza `a` del paso.** En «Padre e hijos», el primero va a `municipio` y sus líneas están en `provincia-detalle.ts`. Todos están en los `visibles` de su vista.
- **No hay en el JSON un nombre de proyecto ni una huella del contenido**: solo `comparacion.titulo`, que es el nombre de la rama si no se pone otro.
- **El ejemplo no tiene nada borrado.** `human-code/lib/grafo/tests/minimo.json` sí: `back/cliente/ClienteAntiguo`.
- `vistas.json` y `grafo.json` del ejemplo se vuelven a escribir byte a byte igual con `json.dumps(d, ensure_ascii=False, indent=1) + "\n"` (comprobado). No hay programa que los genere: se cambian con Python. `test_ejemplo.py` comprueba que los avisos de los dos son iguales.
- `human-code/` aún no está en git: no hay una versión anterior a la que volver ni con la que comparar. **Antes de tocar `example/` se guarda una copia en una carpeta temporal.**

### Números del ejemplo

Para los tests, con los filtros como están al abrir:

| | Sin «Implementaciones» | Con «Implementaciones» |
|---|---|---|
| Piezas y carpetas | 138 y 43 | 156 y 46 |
| `nuevo` / `cambiado` / `receta` / `igual` | 23 / 20 / 37 / 58 | 25 / 20 / 47 / 64 |
| Ficheros que se ven en «Todo el código» | 80 | 92 |

Hay 13 vistas: 5 con pasos (9, 4, 5, 9 y 9) y 8 pantallas, de 13 a 30 piezas, de las que entre 8 y 13 no han cambiado. Y 3 avisos.

## Reglas de todas las tareas

- **Dónde**: `human-code/lib/app/`. Fuera de ahí, solo lo que diga la tarea. **No se tocan `grafo.schema.json`, `tipos.ts` ni el escáner** (`human-code/lib/escaner/`). Si algo no se puede hacer sin cambiarlos, la tarea falla y lo dice.
- **Antes de tocar**, leer `/agents_wiki/human-code/app.md` y el código de al lado. Se carga el skill `angular-developer` y, para Material, `angular-material-developer`.
- **Quién importa a quién**: `features` → `shared` y `core`; `shared/common` → `shared/ui` y `core`; `shared/ui` → solo `shared/ui`.
- **Angular**: componentes sin sufijo, prefijo `hc`, `OnPush`, `input()`, `output()`, `computed` y `linkedSignal`. Plantilla y estilos, en ficheros aparte. Nada de `import()` ni `loadComponent`. En las plantillas de `features/`, de Material solo `mat-icon`.
- **Estilos**: SCSS con BEM y tokens `--hc-sys-*`, sin valores a mano. Un color nuevo se pone en `_variables.scss`. Material, solo con sus `*-overrides`.
- **Lo que decide** (qué filas salen, qué flecha lleva cada una, qué está revisado) son funciones puras en su propio fichero, sin Angular, con su test.
- **Accesible**: todo se puede hacer con el teclado y tiene nombre. **El color nunca es la única señal**: el estado, la flecha, el número y lo revisado van también en el nombre accesible de la fila.
- **Textos, comentarios y nombres, en español.** El código no cita este plan ni nombra ningún proyecto. Los tests sí usan los `id` del ejemplo.
- **Tests**: los de Vitest, `.spec.ts` junto a cada fichero. Los de navegador, en `human-code/lib/app/tests/navegador/`, prueban `plantilla.html` ya compilada: antes, `just build`. Sueltos, desde `human-code/lib`: `node --test 'app/tests/navegador/*.test.ts'`, **mirando que no sean 0**.
- **Git**: ninguna orden que escriba.

## Fases

1. [El árbol sustituye al mapa](tareas-arbol-001.md): el árbol en el centro, y fuera el visualizador y los paneles de versión y altura. El código sigue en su diálogo, con el segundo clic.
2. [Flechas y chincheta](tareas-arbol-002.md): quién usa a quién, y cómo fijarlo.
3. [El código en la pantalla](tareas-arbol-003.md): el panel de la derecha, en claro, y fuera el diálogo.
4. [Recorridos](tareas-arbol-004.md): «Qué mirar», las vistas con pasos y las pantallas, con su lista y la ventana «Todo seguido».
5. [Revisado](tareas-arbol-005.md): marcar lo visto, recordarlo y saber cuánto queda. Y el repaso final.

Cada fase deja el kit compilando y con sus tests pasando. Ninguna deja nada roto a propósito.

## Decisiones

Valen las 15 de [diseno-arbol.md](diseno-arbol.md#decisiones), salvo lo que dicen las [Discrepancias](#discrepancias-con-los-planes-anteriores). Al escribir este plan, la persona ha decidido:

1. **No se avisa de las relaciones con ficheros que no salen.** Ni línea ni número.
2. **Un elemento de una lista sale siempre en ella**, aunque un filtro quite su fichero. Al pulsarlo se ve su código y aparece su fila.
3. **La lista tiene un alto máximo** y se desplaza por dentro. En una pantalla, primero la página, después sus zonas y después el resto.
4. **En «Todo seguido», donde no hay líneas sale el fichero entero**, también en las pantallas. Un aviso sin líneas sobre una carpeta sale solo con su texto.
5. **Un fichero borrado enseña su código de antes, entero y sin tachar**, con un texto arriba que dice que se ha borrado. En el árbol sí va en rojo y tachado.
6. **Con una carpeta seleccionada, o sin nada, a la derecha sale un texto corto.**
7. **Los colores de los estados se cambian en los datos del ejemplo**, para fondo claro.
8. **Se marca como revisada la fila entera**, con todos sus ficheros, y se guarda por proyecto y rama.
9. **Al elegir un recorrido, una pantalla o «Qué mirar», el árbol se reduce a sus ficheros.**
10. **Al elegirlos no se abre ni se cierra ninguna carpeta.** Las que llevan a un paso se abren al pulsarlo.
11. **Pulsar una carpeta la selecciona y la abre.** El triángulo la abre y la cierra sin seleccionarla.
12. **La chincheta está en el hueco de la flecha** de la fila seleccionada, que no lleva flecha.
13. **Si la fila fijada sale del árbol**, por un filtro o por el menú, la chincheta se suelta. Cerrar la carpeta que la contiene no la suelta: esa carpeta enseña la 📌.
14. **Al pulsar un paso, el fichero se abre entero**, desplazado hasta su línea en ocre.
15. **El código, con el tema `github-light`** de Shiki.
16. **«12 de 80» y «quedan 3» cuentan todo lo que ha cambiado en la rama**, aunque un filtro, una carpeta oculta o el menú lo quiten del árbol.
17. **El menú lleva títulos de grupo**: «Todo el código» y «Qué mirar»; después, «Arquitectura», «Recorridos» y «Pantallas».
18. **Las líneas de una fila son «+59 −32»**, y solo la cifra que no sea cero.
19. **Cada trozo de «Todo seguido» lleva 3 líneas a cada lado.**
20. **Los avisos del ejemplo**: el 1, `provincia-detalle.ts`, línea 118; el 2, `municipio-listado.ts`, 37-38; el 3, sin líneas.
21. **En el árbol, primero las carpetas y después los ficheros**, por orden alfabético.
22. **El árbol mide 340 px y la página pide 1280 px** como mínimo.
23. **El número de un paso va en el fichero que tiene sus líneas**, no en el de destino.

**Candidatas a ADR**: las de [diseno-arbol.md](diseno-arbol.md#decisiones) (1, 3 y 10). Las de este plan no lo son.

### Lo que se sigue de ellas

No se ha preguntado, porque sale de lo anterior o es cómo hacerlo:

- **El estado de una carpeta** sale de todo lo que lleva dentro, se vea o no. Una `receta` cuenta como nueva, porque lo es, y una carpeta con todo borrado sale borrada.
- **Una carpeta cerrada lleva la flecha de lo que tiene dentro y se ve.** Si lo relacionado lo quita un filtro, no hay flecha: al abrirla no se encontraría.
- **Las relaciones son las de ahora**: las que solo existían antes no cuentan.
- **Lo revisado se guarda fichero a fichero**, con una huella de su texto de antes y de ahora, aunque se marque la fila entera. Así no se pierde al cambiar «Implementaciones». Como el JSON no dice el proyecto, se guarda con `comparacion.titulo` y la ruta de cada fichero: si dos proyectos coinciden en las dos cosas, la huella los distingue.
- **Las `flechas`, los `rotulos` y las `abiertas` de una vista dejan de usarse** en la app. Siguen en el JSON.
- **Las carpetas `features/mapa` y `visor` conservan su nombre** (ver [Dudas pendientes](#dudas-pendientes)).

## Documentación

Con el skill `k-wiki`. La wiki no cita los planes, y cuenta solo lo que hay al acabar cada fase.

| Fase | Qué se actualiza |
|---|---|
| 1 | Se borra `human-code/visualizador.md` y se quitan sus enlaces. `app.md`: el árbol, qué filas salen, los clics, los paneles que quedan, la barra y los tests. `glosario.md`: fuera «mapa» en todas las entradas. `grafo.md`: lo que nombra del mapa y del visualizador, y los colores. `ADR.md`: fuera 04, 05 y 06; se reescribe el 03; se retocan el 09 (nombra `visualizador/`), el 10 («Versión») y el 11 («una sola fila»); entra «El centro es un árbol de carpetas, no un mapa», todavía con el código en su diálogo. `index.md`: el resumen de human-code, sus páginas y la fila de `just test-offline-slow` |
| 2 | `app.md`: las flechas y la chincheta. `glosario.md`: «chincheta». `ADR.md`: «Las relaciones son flechas de color junto al icono» |
| 3 | `app.md`: el panel del código en lugar del diálogo, el tema y los colores del diff. `ADR.md`: el del árbol pasa a decir que el código va siempre al lado |
| 4 | `app.md`: el menú, los recorridos y «Todo seguido». `glosario.md`: «recorrido». `grafo.md`: los avisos del ejemplo con líneas. `ADR.md`: se retoca el 10 y entra «Todo lo que se recorre tiene la misma forma» |
| 5 | `app.md`: lo revisado, qué se recuerda en el navegador y un repaso de la página entera |

Siempre, `agents_wiki/index.md` si cambia una `description`. Los números de ADR quitados no se reutilizan, como el 07.

**El texto de los tres ADR nuevos** está en [diseno-arbol.md](diseno-arbol.md#documentación), con estos cambios por lo decidido aquí:

- *El centro es un árbol de carpetas*: la decisión queda «un solo árbol, que no se reordena. Al elegir un recorrido se reduce a sus ficheros, pero no abre ni cierra carpetas. El código va siempre al lado».
- *Las relaciones son flechas de color*: se añade a las consecuencias «no se avisa de lo relacionado que un filtro quita: para verlo todo hay que marcar "Sin cambios"».
- *Todo lo que se recorre tiene la misma forma*: se añade a la decisión «lo de la lista sale siempre, aunque un filtro quite su fichero».

**ADR-03**, reescrito:

```markdown
## ADR-03 · El color del icono es el estado, y nada más

**Contexto:** quien revisa una rama tiene que ver de un vistazo qué es nuevo, qué se repite y qué ha cambiado.
**Decisión:** el color del icono de una fila es su estado, también en una carpeta, que lleva el que resume lo que tiene dentro. Ninguna otra cosa de la fila usa esos colores. Cuánto ha cambiado se dice con números.
**Alternativas descartadas:**
- *Un color por tipo de fichero*: lo que es ya lo dice el dibujo del icono.
- *Colorear la fila o el nombre*: demasiado color, y no deja sitio a las flechas.

**Consecuencias:** los colores van en el JSON y están pensados para fondo claro. Las flechas y las marcas no pueden parecerse a ellos.
```

**ADR-10**: en la decisión, el menú lleva también «Qué mirar» y agrupa las vistas por su `grupo`; los filtros siguen ganando en el árbol, pero no en la lista de un recorrido. Se quita de las consecuencias que un paso pueda no salir, y de las alternativas descartadas, los grupos fijos.

## Dudas pendientes

- **Si `features/mapa` y `visor` deben cambiar de nombre**, ahora que no hay mapa. Nadie lo ha decidido. Mientras tanto se quedan, para no mezclar el cambio con mover ficheros.

## Discrepancias con los planes anteriores

Con [diseno-arbol.md](diseno-arbol.md), que no se toca:

- Dice que elegir un recorrido o una pantalla abre carpetas. **No las abre**; las abre pulsar un paso.
- Dice que una carpeta solo la abre la persona, y que hay un solo árbol. Sigue siendo así, pero **el árbol se reduce** a lo del recorrido elegido, y **pulsar una carpeta la abre**.
- «Todo seguido» **sí se ofrece en las pantallas**, con los ficheros enteros. Su duda 4 recomendaba lo contrario.
- No se pone la línea «y 3 sin cambios que no se ven», que recomendaba su duda 1.
- El código de un fichero borrado va **sin tachar**. Su duda 5 recomendaba tacharlo.
- Un fichero sin cambios elegido **desde una lista** enseña su código directamente, sin pasar por el enlace.

Con [3-app.md](diseno/3-app.md): el `grupo` de una vista pasa a mirarse en el menú.

Con [tareas-4-escaner.md](tareas-4-escaner.md), que **hay que repasar antes de aplicarlo**, además de lo que ya dice el diseño:

- Los colores de los estados que escribe el escáner son los nuevos del ejemplo, no los del anexo 1 (`tareas-4-escaner-002.md`).
- Al rehacer el ejemplo hay que conservar las líneas de los avisos (`tareas-4-escaner-004.md`), y ya no hay tests del visualizador.
- El skill tiene que pedir las líneas de cada aviso (`tareas-4-escaner-005.md`).

## Descartado

Además de lo del [diseño](diseno-arbol.md#descartado):

- **Avisar de las relaciones que no se ven**: la persona no lo quiere.
- **El árbol entero durante un recorrido, con los números puestos**: prefiere que se reduzca.
- **Abrir las carpetas al elegir un recorrido.**
- **Un botón de chincheta encima del árbol**: basta con el hueco de la flecha.
- **Conservar la chincheta de algo que ya no está en el árbol**: habría flechas sin saber de qué.
- **night-owl-light y light-plus** como tema del código.
- **Que cada fichero se marque como revisado por su cuenta**: se marca la fila.
- **Convertir `arbol-checks` en el árbol nuevo**: son filas distintas, y el panel de carpetas ocultas funciona.

## Fuera de alcance

- Lo del [diseño](diseno-arbol.md#fuera-de-alcance): ver en qué línea se usa algo, y el formato del JSON y el escáner.
- Varias pestañas con una chincheta cada una: más adelante.
- Las capturas de las pantallas, el buscador, «Comparar con…» y las notas de una vista.
- Firefox, Safari, pantallas táctiles y lectores de pantalla.

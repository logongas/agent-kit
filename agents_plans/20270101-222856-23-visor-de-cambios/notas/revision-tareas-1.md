---
description: Primera revisión conjunta de los 4 planes de tareas de human-code contra el diseño, las arquitecturas, el registro y el encargo, con los fallos encontrados, su gravedad y su arreglo, y lo que se ha comprobado ejecutándolo.
---

# Revisión de las tareas, 1

**Resultado: 1 fallo grave, 3 medios y 5 menores.** El grave y dos de los medios son lo mismo visto desde tres sitios: el plan 4 se escribió antes de que la pieza 1 se quedara con el comprobador, y solo se retocó su plan general, no las tareas. Los planes 2 y 3 casan entre sí y con los anexos.

Grave: hay que corregirlo antes de implementar. Medio: se puede empezar, pero dará trabajo doble, un dato falso o un hueco. Menor: lo resuelve quien haga la tarea, pero cuesta poco dejarlo bien.

## Graves

### G1. El plan 4 manda rehacer el comprobador de la pieza 1, y descarta el esquema en el que se basa

**Sitio:** `tareas-4-escaner.md`, «Descartado» (línea 163) y «Qué hay y qué se espera»; `tareas-4-escaner-001.md`, tareas 2 («Comprobar que un grafo.json cumple el formato») y 3 («Validar vistas.json»); `diseno/4-escaner.md`, «Comprobaciones» (línea 286).

La pieza 1 deja hechos y probados `esquema.py`, `grafo.py` y `validar.py`, y un ADR: la forma está en `grafo.schema.json` y Python lo interpreta. Al llegar el plan 4, su subagente lee cosas que se contradicen:

- El plan general dice «se amplían, no se escriben otra vez», pero también tiene **«Un esquema JSON» en «Descartado»**, y `do-plan-aplicar` ordena no hacer nada de lo descartado. Además dice que, si algo se contradice, mandan los anexos, y el anexo 4 dice «se escriben a mano, sin esquema». El cambio no está en sus «Discrepancias». Siguiendo esas reglas, lo correcto sería quitar `esquema.py`.
- La tarea 2 describe `grafo.py` desde cero, con la lista entera de comprobaciones y sus tests. Solo son nuevos `piezas_de` y `saltos_hacia`.
- La tarea 2 pone en `comprobar_grafo` las vistas de grupo `"pantalla"`; en la pieza 1 no mira ninguna vista: lo hace `errores_de_vistas`.
- La tarea 3 pide `validar(grafo, vistas)` con todas las reglas. Ya existe `errores_de_vistas(indice, vistas, avisos)`, y la tarea no la nombra.
- La tarea 2 pide otro grafo mínimo en `tests/datos.py`. Ya existe `lib/grafo/tests/minimo.json`, hecho para eso.

**Arreglo:**
1. Quitar «Un esquema JSON» de «Descartado» y añadir a «Discrepancias» que la forma la dice el esquema de la pieza 1.
2. Corregir la frase del anexo 4: la forma, con el esquema; a mano, lo que un esquema no puede decir.
3. Reducir la tarea 2 a lo que falta: `piezas_de`, `saltos_hacia`, mensajes que propongan el `id` parecido y sus tests, sobre `minimo.json`.
4. Reducir la tarea 3 a lo que falta, como ya dice el registro: la orden; `validar(grafo, vistas)`, que llama a `errores_de_vistas` y añade las dos reglas de `pantalla` y los campos desconocidos de la raíz de `vistas.json`; `unir`; y las ayudas de los mensajes (saltos que salen de `de`, línea donde sí está la `marca`, `id` parecido).

## Medios

### M1. `receta.py` y `pantallas.py` cambian de firma sin decir qué pasa con lo que ya hay

**Sitio:** `tareas-4-escaner-003.md`, «Encontrar la receta repetida»; `tareas-4-escaner-004.md`, tarea 1.

| Función | Como la deja la pieza 1 | Como la pide el plan 4 |
|---|---|---|
| `receta.formas(nombre)` | Lista, de la más larga a la más corta. `usadas` y `entidad_propia` la usan | `set[str]` |
| Quitar acentos | La `ñ` se queda | Cada carácter pasa a `NFD[0]`: la `ñ` pasa a `n` |
| `pantallas.alcance` | `alcance(raiz, relaciones)` | `alcance(grafo, raiz)`, con los argumentos al revés |
| Vistas de las pantallas | `vistas_de_pantallas(nodos, relaciones, pantallas)` | Dentro de `poner(grafo, leidas)`, sin nombrar la que existe |

Cambiarlas rompe `test_receta.py`, `test_pantallas.py` y `test_ejemplo.py`, y las dos tareas no dicen que ya existan.

**Arreglo:** dejar las firmas de la pieza 1. En la fase 3, escribir solo `entidades` y `poner_recetas`, que usan `formas`, `plural` y `nombres`. En la 4, solo `poner`, que usa `alcance` y `vistas_de_pantallas`.

### M2. agent-progress cuenta las tareas del plan 1 como del plan 4

**Sitio:** `tareas-4-escaner.md`, línea 32, el enlace `[su interfaz](tareas-1-grafo-json.md#la-interfaz)`.

agent-progress sigue los enlaces a otros `.md` de la misma carpeta, salvo los de `sources`. Comprobado con `extraer.py`: el plan 4 da **45 tareas en vez de 34**, con el plan 1 y sus dos fases colgando de él. Empezaría con 11 hechas.

**Arreglo:** escribir la ruta como código (`` `tareas-1-grafo-json.md`, «La interfaz» ``) en vez de como enlace. Comprobado: salen 34. No sirve ponerlo en `sources`: `planes.py hojas` dejaría de dar el plan 1 como pendiente.

### M3. Nadie prueba el escáner con otra rama, y el diseño lo pide

**Sitio:** falta en `tareas-4-escaner-005.md`. Lo pide el final de `diseno/4-escaner.md`: «Antes de llamarlo genérico hay que pasarlo por otra rama, que es donde se verá lo que se escribió a mano sin darse cuenta».

El plan promete «cualquier rama», pero todo lo real se prueba con la 23: la foto, la carpeta viva y el recorrido del skill. Los repositorios de mentira los escribe quien escribe el código. Tampoco está en «Fuera de alcance».

**Arreglo:** añadir a «Comprobar que todo funciona» de la fase 5 un escaneo, solo leyendo, de otro tramo de la historia del proyecto de prueba con `--base` y `--actual`, o de otro repositorio con Angular o Spring que haya en la máquina: que acabe con 0, que los avisos sean de verdad y que el HTML se abra. Si no se quiere hacer, decirlo en «Fuera de alcance» y en la wiki.

## Menores

1. **El bloque de tests de `escaner/` se crea tres veces.** Lo crea la pieza 1 (`tareas-1-grafo-json-001.md`, tarea 3), con `-t human-code/lib`. `tareas-3-app-002.md`, tarea 3, pide `test_construir.py` «como bloque», y se lanzaría dos veces. `tareas-4-escaner-001.md`, tarea 1, dice que «el bloque pasa a ser» el que ya es, y pide el `-t` y el `__init__.py` que ya están. **Arreglo:** en la 3, «lo recoge el bloque que ya hay; se importa como `escaner.construir`»; en la 4, quitar ese párrafo.
2. **`construir` con grafos que no cumplen el contrato.** La pieza 4 hace que lance antes `comprobar_grafo`, y los tests de `construir.py` y los grafos a mano de la pieza 3 pueden no cumplirlo: dejarían de pasar, y la tarea dice que «siguen pasando sin aflojar ninguno». Además, con otro `formato` saldría el error del esquema y no el que dice qué hacer. **Arreglo:** en `tareas-3-app-002.md` y `-006.md`, partir de `minimo.json`, que ya tiene un borrado y un renombrado; en la pieza 4, mirar el `formato` antes que el resto.
3. **La configuración del ejemplo se queda sin lo de capturar.** `tareas-1-grafo-json-002.md` dice «lo de capturar lo añadirá el escáner», y ninguna tarea del plan 4 lo hace. **Arreglo:** añadirlo a la tarea de rehacer el ejemplo, con las 8 pantallas y sin haberlo ejecutado, o quitar la frase.
4. **El `id` de una pantalla se comprueba con dos reglas.** El esquema solo admite minúsculas, números y guiones; `leer_captura` (`tareas-4-escaner-004.md`, tarea 2), lo que valga en un nombre de fichero. `Mi_Pantalla` se capturaría y después la rechazaría `escanear`. **Arreglo:** usar en `leer_captura` la regla del esquema y decirla en el anexo 1.
5. **Restos en el borrador de la pieza 1.** `package.json` pide `typescript` `^6.0.2`, pero el código de las arquitecturas se comprobó con la 7.1.2 y el plan 3 pide versiones exactas. Un comentario del esquema nombra `escaner/comprobar.py` (es `grafo.py` y `validar.py`) y otro de `tipos.ts`, `tests/tipos.test.ts` (es `esquema.test.ts`). **Arreglo:** poner 7.1.2 exacta y corregir los dos comentarios.

## Lo que se ha comprobado

**Ejecutado**, en carpetas temporales ya borradas:
- `planes.py hojas` da los 4 planes y `cadena` da cada uno con sus fases en orden. Con una copia del plan 1, `sesion-inicio` y `sesion-fin --aplicado` ven sus 11 tareas, no lo dan por aplicado mientras falten y sí al marcarlas.
- `extraer.py` de agent-progress cuenta bien los planes 1, 2 y 3 (11, 30 y 39). El 4, no (M2).
- Todos los enlaces de los 22 ficheros de tareas llevan a un fichero y a un apartado que existen.
- El borrador de la pieza 1 genera el ejemplo y cumple el contrato: 156 piezas, 46 carpetas, 399 relaciones, 13 vistas, 36 pasos con código, 24 peticiones, 84 piezas de antes y 43 ficheros con diff.
- Con ese ejemplo, el hilo de `tabla` llega a 5 pantallas, el de `MunicipioDaoImpl` a 6 y el de `MunicipioServiceImpl` a 4, como piden los tests del plan 3.
- `prueba-escaner.py` da los números que dice el plan 4, y ninguna relación cambia de `flujo` o `detalle` entre versiones: regenerar el ejemplo no cambiará las 399.

**Leído:**
- Los 37 puntos de la lista de aceptación tienen su tarea: 1 a 3, plan 1, fase 2; 4 a 12, plan 2, con repaso en su fase 5; 13 a 30, plan 3, con un test por punto en su fase 6; 31 a 37, plan 4, con repaso en su fase 5.
- Las 32 decisiones están cubiertas y ninguna tarea choca con ellas.
- La API del visualizador, `EstadoMapa` y los avisos son iguales en el anexo 2, el plan 2 y lo que usa la app. Los tamaños del mapa coinciden.
- Existen los scripts, las funciones de `comun.sh`, las del instalador, `capturas.py` y las páginas de la wiki que nombran las tareas.

**No comprobado:** no se ha vuelto a compilar el código de las arquitecturas ni a instalar las dependencias; se acepta lo que dicen los planes. No se ha abierto ninguna página en el navegador.

## Respuesta: qué se ha corregido

Los 9 fallos son ciertos y están corregidos; ninguno se ha rechazado. Solo se han cambiado los planes, los anexos 1 y 4 y el borrador de la pieza 1: no hay código de human-code todavía.

| Fallo | Qué se ha hecho |
|---|---|
| G1 | Fuera de «Descartado» el esquema, y dicho en «Discrepancias» y en el anexo 4. Las tareas 2 y 3 de la fase 1 solo piden lo que falta, con las firmas de la pieza 1 y sobre `minimo.json`. Las vistas que genera `escanear` las pasa por `errores_de_vistas` (fase 4), porque `comprobar_grafo` no las mira |
| M1 | Las fases 3 y 4 usan `formas`, `sin_acentos`, `nombres`, `alcance` y `vistas_de_pantallas` como están, y solo añaden `entidades`, `poner_recetas` y `poner` |
| M2 | La interfaz de la pieza 1 se nombra sin enlace |
| M3 | Tarea propia en la fase 5, y no dentro de la de comprobar, porque puede obligar a corregir adaptadores. Lleva dos tramos ya elegidos mirando su historia: uno del proyecto de prueba y otro de `prueba-bucle-ralph`. **El escáner aún no existe, así que no se ha escaneado ninguno** |
| Menor 1 | No se crea otro bloque de tests, ni en la pieza 3 ni en la 4 |
| Menor 2 | Los grafos de los tests salen de `minimo.json`, y `construir` mira antes el `formato` |
| Menor 3 | Lo de capturar se añade al rehacer el ejemplo, con sus 8 pantallas y sin lanzarlo |
| Menor 4 | `leer_captura` usa la regla del esquema, y el anexo 1 la dice |
| Menor 5 | TypeScript 7.1.2, `ajv` 8.21.0 y `@types/node` 24.19.5, exactas, y los dos comentarios. El borrador compila con ellas (comprobado) |

Además, dos cosas que no estaban en la lista: `test_reglas.py` habría rechazado los módulos de la pieza 1, que empiezan por su descripción, y el `__init__.py` vacío; y la foto de la rama 23 se monta en `master`, que es la rama que pide su configuración.

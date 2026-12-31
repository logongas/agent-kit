# human-markdown

Una aplicación para revisar en el navegador las especificaciones que escribe el agente y pedirle cambios desde allí.

Una **especificación** cuenta lo que se va a construir, antes de escribir el código: qué datos se guardan, qué pantallas hay, qué reglas se cumplen y qué hace cada usuario. Corregirla cuesta mucho menos que corregir el programa ya hecho, pero en un fichero largo es fácil que se te escape algo. Aquí la ves con dibujos, diagramas y enlaces, marcas lo que ya has revisado y, si algo no te convence, se lo pides al agente sin salir de la página.

![La vista de requisitos: a la izquierda, el menú con las vistas; arriba, cuánto llevas revisado](../img/human-markdown/requisitos.png)

- [Instalarlo](#instalarlo)
- [Empezar](#empezar)
- [Las vistas](#las-vistas)
- [Marcar lo que has revisado](#marcar-lo-que-has-revisado)
- [Decidir lo pendiente](#decidir-lo-pendiente)
- [Pedir un cambio](#pedir-un-cambio)
- [Cerrarlo y volver otro día](#cerrarlo-y-volver-otro-día)

## Instalarlo

Al [instalar agent-kit](../README.md#instalar-agent-kit), contesta que sí a «¿Instalar human-markdown…?». Si contestaste que no, vuelve a lanzar el instalador desde tu carpeta personal y contesta que sí:

```bash
cd ~
agent-kit-install.sh
```

Se instala una vez por ordenador y vale para todos tus proyectos. Se actualiza con el resto de agent-kit.

El instalador pone también [herdr](https://herdr.dev), si no lo tienes. Es una terminal para trabajar con agentes, y es por donde le llega al agente lo que le pides desde el navegador.

## Empezar

**1. Abre el agente dentro de herdr.** Abre una terminal nueva y escribe:

```bash
herdr
```

Dentro de herdr, ve a la carpeta del proyecto y abre el agente como siempre, por ejemplo con `claude`.

Si lo abres fuera de herdr, puedes ver la especificación y marcar lo revisado, pero no enviarle nada al agente desde el navegador.

**2. Pídele una especificación.** Con tus palabras:

```text
Escribe la especificación de una aplicación para reservar las pistas de un polideportivo
```

O con [`/do-plan`](../README.md#do-plan), que te pregunta antes todo lo que no le has dicho y la guarda con los demás planes:

```text
/do-plan la especificación de una aplicación para reservar pistas, para revisarla en human-markdown
```

**3. Abre la dirección que te da.** Al acabar, el agente te da una dirección como `http://127.0.0.1:3000/`. Ábrela en el navegador de ese mismo ordenador. Si no te la da, pídesela: «ábreme la especificación en human-markdown».

## Las vistas

El menú de la izquierda lleva a cada parte de la especificación:

| Vista | Qué ves |
|---|---|
| **Progreso** | Cuánto te falta por revisar |
| **Pendiente** | Lo que el agente necesita que decidas |
| **Contexto** | Qué es la aplicación, para quién y qué problema resuelve |
| **Actores** | Quién la usa y qué hace cada uno |
| **Requisitos** | Qué tiene que cumplir y qué parte de la especificación lo cubre |
| **Entidades** | Los datos que se guardan, sus reglas y qué se puede hacer con ellos |
| **Diagramas de entidades** | Cómo se relacionan esos datos |
| **Estados** | Por qué estados pasa algo a lo largo de su vida, como una cuenta abierta o cerrada |
| **Reglas y validaciones** | Todas las reglas juntas |
| **Pantallas** | El boceto de cada pantalla, qué se puede hacer en ella y cómo se comporta |
| **Diagramas de pantallas** | Cómo se va de una pantalla a otra |
| **Casos de uso** | Lo que hace cada usuario, paso a paso |

Casi todas tienen una lista: elige en ella lo que quieres ver.

En **Pantallas**, el boceto dice qué hay en la pantalla y dónde, no los colores ni el aspecto final:

![El boceto de una pantalla, con sus operaciones, sus casos de uso y cómo se comporta](../img/human-markdown/pantallas.png)

En **Casos de uso**, cada paso señala con una flecha roja en qué parte de la pantalla ocurre. En la pestaña *Escenarios* está lo mismo con datos concretos:

![Un caso de uso dibujado pantalla a pantalla, con sus pasos numerados](../img/human-markdown/casos.png)

En los diagramas puedes arrastrar las cajas para colocarlas como mejor se entiendan. Pulsa una entidad o una pantalla para ver su detalle:

![Un diagrama con cuatro entidades y sus relaciones](../img/human-markdown/diagramas-entidades.png)

Los códigos como `R-01` o `CU-04` son el nombre corto de cada cosa. Púlsalos para ver a qué se refieren. El botón `?` de arriba a la derecha dice qué significa cada sigla.

## Marcar lo que has revisado

Cada cosa tiene al lado una casilla. Púlsala cuando la hayas leído y estés de acuerdo; si la pulsas otra vez, se desmarca. Solo la marcas tú: el agente no lo hace nunca.

| Casilla | Qué significa |
|---|---|
| Vacía | No la has revisado |
| Verde con `✓` | Revisada |
| Amarilla con `!` | La revisaste, pero ha cambiado después |

**Si algo cambia después de revisarlo**, deja de contar como revisado y su casilla se pone amarilla. Léelo otra vez y vuelve a marcarlo. Así, tras cada cambio, solo repasas lo que ha cambiado. Un diagrama también se pone amarillo si cambia algo de lo que sale en él.

**Cada casilla vale solo para lo suyo**, no para lo que tiene dentro. Marcar una pantalla no marca las reglas de esa pantalla, que tienen su propia casilla. El número de al lado, como `0/3`, cuenta las dos cosas: lo que llevas revisado y el total.

En **Progreso** ves lo que falta de cada tipo y cuántas cosas han cambiado. Pulsa una rueda para ir a revisarlas:

![La vista de progreso, con una rueda por cada tipo y avisos en lo que ha cambiado](../img/human-markdown/progreso.png)

## Decidir lo pendiente

En **Pendiente** está lo que el agente no sabe seguro. El número rojo del menú dice cuántas cosas te quedan por decidir.

![La vista de lo pendiente, con un supuesto ya confirmado y otros por confirmar o corregir](../img/human-markdown/pendiente.png)

- **Supuestos**: lo que ha decidido él sin preguntarte. Si está bien, pulsa **Confirmar**. Si no, pulsa **Corregir**, escribe cómo tiene que ser y pulsa **Enviar corrección**.
- **Preguntas abiertas**: lo que no ha podido decidir. Escribe la respuesta y pulsa **Enviar respuesta**.

La casilla de cada una se marca sola al enviarla.

Cada decisión le llega al agente, que la escribe en su sitio de la especificación. Cuando acaba, desaparece de la lista.

Lo que ya has enviado no se puede deshacer aquí. Si te has equivocado, díselo al agente.

## Pedir un cambio

El robot 🤖 es el botón para hablar con el agente:

- **Sobre algo concreto**: pasa el ratón por encima, por ejemplo de un campo, una regla o un paso, y pulsa el robot pequeño que sale en su esquina.
- **Sobre toda la vista**: pulsa el robot grande, abajo a la derecha.

Escribe lo que quieres cambiar y pulsa **Enviar**. No hace falta que expliques a qué te refieres: en «Sobre qué» se ve lo que has señalado, y el agente también lo recibe.

![La ventana para pedir un cambio sobre la entidad Cliente](../img/human-markdown/peticion.png)

El agente cambia la especificación y la página se actualiza sola, sin que la recargues. Puedes ver lo que hace en herdr. Si tiene alguna duda, te la pregunta allí, no en el navegador.

**Si no se envía**, la ventana sigue abierta y te dice por qué:

- *El agente está esperando un permiso*: ve a herdr, contéstale y vuelve a pulsar **Enviar**.
- *No hay agente al que mandar peticiones*: lo abriste fuera de herdr. Abre el agente dentro de herdr y pídele que pare human-markdown y te lo vuelva a abrir.

Haz también esto último si cierras el agente y abres otro: las peticiones van siempre al que te dio la dirección.

## Cerrarlo y volver otro día

Cuando acabes, pídeselo al agente:

```text
Para human-markdown
```

Si solo cierras la pestaña del navegador, sigue en marcha y puedes volver a la misma dirección.

Lo que has marcado no se pierde: se guarda en el proyecto, en un fichero `spec.json` junto a la especificación. No lo borres, y commitéalo con ella. Para seguir otro día, dile al agente:

```text
Ábreme la especificación en human-markdown
```

La especificación está lista cuando no queda nada pendiente y lo has revisado todo. Entonces puedes seguir con [`/do-plan`](../README.md#do-plan), para que el agente prepare las tareas a partir de ella.

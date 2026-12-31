---
description: Qué contiene una especificación, cómo se identifican sus artefactos, cómo se relacionan entre sí y por qué vistas se recorre en la app
---

# Especificación

La especificación (`spec/spec.md`) cuenta **qué** hay que construir, sin decir cómo. Es markdown
normal más bloques con tipo, para que se lea como un documento y a la vez se sepa qué es cada
cosa. Junto a ella solo hay otro fichero, `spec/spec.json`: la misma especificación en JSON más lo
que ha hecho la persona en la app (ver [Revisado](revisado.md)).

## Secciones

1. **Resumen**: qué es y para quién, en un párrafo.
2. **Problema**: qué duele hoy.
3. **Actores**: quién usa el sistema, también los sistemas externos sin pantallas (como VISA) y la
   propia aplicación cuando hace algo sola.
4. **Requisitos**: `R-nn`, cada uno con prioridad `imprescindible`, `deseable` o `fuera de alcance`.
5. **Entidades**, con sus operaciones y sus [reglas](reglas.md), y sus **estados**.
6. **Breadboards** y **wireframes**: las pantallas y cómo se navega entre ellas.
7. **Casos de uso** y sus **escenarios**.
8. **Supuestos** (`S-nn`) y **preguntas abiertas** (`Q-nn`).

## Artefactos

- **Actor**: quien usa el sistema. Dice qué casos de uso puede hacer. Lo que la aplicación hace sola
  lo hace también un actor, declarado como cualquier otro (por ejemplo, `System`). Una operación o un
  caso de uso nombra a su actor por su nombre o por sus primeras palabras («Cliente» vale por
  «Cliente particular» y por «Cliente empresa»), y puede nombrar varios separados por comas.
- **Entidad**: un concepto con sus campos, sus relaciones y sus operaciones, como una clase. Toda
  entidad tiene las cuatro operaciones básicas, **Crear, Leer, Modificar y Borrar**, con esos
  nombres aunque el botón diga otra cosa, más las propias del dominio (Cerrar, Cobrar…). **Lo que
  no se declara no se permite.**
- **Operación** (`Cuenta · Crear`): qué actor la hace, qué campos envía, qué registros ve (en
  Leer), sus validaciones y lo que hace el sistema después. Si se permite, su actor es obligatorio y
  tiene que existir.
- **Estados**: el ciclo de vida de una entidad. Sus estados son los valores de un campo de la
  entidad.
- **Pantalla** (`P-nn`): un boceto de baja fidelidad (wireframe) que dice qué hay y dónde, no cómo
  se ve, y a qué pantalla lleva cada botón (breadboard). Un actor sin pantallas tiene en su lugar
  una **cola** de peticiones. El boceto declara además las **acciones de la pantalla**: qué
  operaciones de entidad se hacen en ella y cuándo se lanza cada una (al cargar, al pulsar
  «Buscar», al pulsar un elemento de una tabla…). La operación sigue siendo de su entidad, con sus
  validaciones y reglas; la pantalla solo dice que se hace allí. Las acciones son de la pantalla
  entera, también si tiene pestañas, y una pantalla puede declarar operaciones que ningún caso de
  uso recorre.
- **Caso de uso** (`CU-nn`): lo que hace un actor, paso a paso, con las pantallas por las que pasa
  y la operación que dispara cada paso (`[Transferencia.Crear]`). Cada paso **ocurre en una
  pantalla**: en la que se está cuando se da (la última a la que han llevado los pasos anteriores),
  salvo que el paso sea llegar a otra (lleva a ella y no es una *acción de la persona*, como pulsar,
  elegir o escribir); una alternativa ocurre en la pantalla del paso del que sale.
  Un paso solo puede disparar una operación que se permita y que declare la pantalla en la que
  ocurre. Las alternativas (`2b`, `2c`…) son solo lo que no es el fallo de una regla: cancelar,
  volver…
- **Escenario** (`ESC-nn`): un caso de uso contado con datos concretos (de qué se parte, qué
  escribe y pulsa el usuario y qué ve al final). Son la definición de «hecho»: entre todos prueban
  las reglas y la navegación de su caso de uso. Su tipo es `feliz`, `error`, `alternativa` o
  `pantalla`. Sus pasos cumplen lo mismo que los de su caso de uso: solo disparan operaciones de la
  pantalla en la que ocurren.
- **Diagrama parcial**: un subconjunto con nombre de las entidades o de las pantallas, para cuando
  un diagrama con todas es demasiado grande. Si hay alguno, solo se enseñan los parciales; si no
  hay ninguno, uno con todas.
- **Supuesto** (`S-nn`): algo que el agente decidió sin preguntar. La persona lo confirma o lo
  corrige.
- **Pregunta abierta** (`Q-nn`): algo que el agente no pudo decidir. La persona la responde.

Los supuestos y las preguntas desaparecen de la especificación cuando el agente incorpora la
decisión de la persona.

## Identificadores

Son de dos dígitos y globales en la especificación: `R-nn`, `CU-nn`, `ESC-nn`, `P-nn`, `S-nn`,
`Q-nn` y los de las reglas (`RES-nn`, `CC-nn`, `VAL-nn`, `RN-nn`, `RUI-nn`). Cualquier referencia
lleva al artefacto que nombra; si el artefacto no existe, se avisa.

## Lo que enseña la app

La especificación se recorre por vistas, todas enlazadas entre sí. En el menú van en este orden,
agrupadas:

| Grupo | Vista | Qué enseña |
|-------|-------|------------|
| | Progreso | Cuánto se ha revisado, en total y por tipo de artefacto |
| | Pendiente | Supuestos y preguntas abiertas, para confirmar, corregir o responder |
| General | Contexto | Resumen y problema |
| General | Actores | Cada actor, con los casos de uso y las operaciones que hace |
| General | Requisitos | Los requisitos, por prioridad, y qué los cubre |
| Datos | Entidades | La ficha de cada entidad, con sus campos, sus relaciones, sus reglas y sus operaciones |
| Datos | Diagramas de entidades | Las entidades y cómo se relacionan. Al pulsar una se abre su ficha |
| Datos | Estados | El diagrama de estados de cada entidad que tiene ciclo de vida |
| Datos | Reglas y validaciones | Todas las reglas, por tipo, menos las restricciones de campo, que se ven en su entidad |
| Interfaz | Pantallas | La ficha de cada pantalla: su boceto, qué se puede hacer en ella (las operaciones que declara, cada una un enlace a su ficha en la entidad), los casos de uso en los que está y cómo se comporta. También sus supuestos y preguntas abiertas, que se pueden contestar allí mismo |
| Interfaz | Diagramas de pantallas | El mapa de navegación con los bocetos: a qué pantalla se va desde cada una. Al pulsar una se abre su ficha |
| Comportamiento | Casos de uso | El flujo dibujado, su descripción en texto y sus escenarios |

Las cajas de los diagramas se pueden mover; su posición es de la persona y se guarda con la
especificación.

---
description: Qué contiene una especificación, cómo se identifican sus piezas y cómo se relacionan entre sí
---

# Especificación

La especificación (`spec/spec.md`) cuenta **qué** hay que construir, sin decir cómo. Es markdown
normal más bloques con tipo, para que se lea como un documento y a la vez se sepa qué es cada
cosa. Junto a ella solo hay otro fichero, `spec/spec.json`: la misma especificación en JSON más lo
que ha hecho la persona en la app (ver [Revisado](revisado.md)).

## Secciones

1. **Resumen**: qué es y para quién, en un párrafo.
2. **Problema**: qué duele hoy.
3. **Actores**: quién usa el sistema, también los sistemas externos sin pantallas (como VISA).
4. **Requisitos**: `R-nn`, cada uno con prioridad `imprescindible`, `deseable` o `fuera de alcance`.
5. **Entidades**, con sus operaciones y sus [reglas](reglas.md), y sus **estados**.
6. **Breadboards** y **wireframes**: las pantallas y cómo se navega entre ellas.
7. **Casos de uso** y sus **escenarios**.
8. **Supuestos** (`S-nn`) y **preguntas abiertas** (`Q-nn`).

## Piezas

- **Actor**: quien usa el sistema. Dice qué casos de uso puede hacer.
- **Entidad**: un concepto con sus campos, sus relaciones y sus operaciones, como una clase. Toda
  entidad tiene las cuatro operaciones básicas, **Crear, Leer, Modificar y Borrar**, con esos
  nombres aunque el botón diga otra cosa, más las propias del dominio (Cerrar, Cobrar…). **Lo que
  no se declara no se permite.**
- **Operación** (`Cuenta · Crear`): qué actor la hace, qué campos envía, qué registros ve (en
  Leer), sus validaciones y lo que hace el sistema después.
- **Estados**: el ciclo de vida de una entidad. Sus estados son los valores de un campo de la
  entidad.
- **Pantalla** (`P-nn`): un boceto de baja fidelidad (wireframe) que dice qué hay y dónde, no cómo
  se ve, y a qué pantalla lleva cada botón (breadboard). Un actor sin pantallas tiene en su lugar
  una **cola** de peticiones.
- **Caso de uso** (`CU-nn`): lo que hace un actor, paso a paso, con las pantallas por las que pasa
  y la operación que dispara cada paso (`[Transferencia.Crear]`). Las alternativas (`2b`, `2c`…)
  son solo lo que no es el fallo de una regla: cancelar, volver…
- **Escenario** (`ESC-nn`): un caso de uso contado con datos concretos (de qué se parte, qué
  escribe y pulsa el usuario y qué ve al final). Son la definición de «hecho»: entre todos prueban
  las reglas y la navegación de su caso de uso. Su tipo es `feliz`, `error`, `alternativa` o
  `pantalla`.
- **Diagrama parcial**: un subconjunto con nombre de las entidades o de las pantallas, para cuando
  el diagrama completo es demasiado grande.
- **Supuesto** (`S-nn`): algo que el agente decidió sin preguntar. La persona lo confirma o lo
  corrige.
- **Pregunta abierta** (`Q-nn`): algo que el agente no pudo decidir. La persona la responde.

Los supuestos y las preguntas desaparecen de la especificación cuando el agente incorpora la
decisión de la persona.

## Identificadores

Son de dos dígitos y globales en la especificación: `R-nn`, `CU-nn`, `ESC-nn`, `P-nn`, `S-nn`,
`Q-nn` y los de las reglas (`RES-nn`, `CC-nn`, `VAL-nn`, `RN-nn`, `RUI-nn`). Cualquier referencia
lleva a la pieza que nombra; si la pieza no existe, se avisa.

## Lo que enseña la app

La especificación se recorre por vistas, todas enlazadas entre sí:

| Vista | Qué enseña |
|-------|------------|
| Progreso | Cuánto se ha revisado, en total y por vista |
| Contexto | Resumen y problema |
| Requisitos | Los requisitos y qué los cubre |
| Actores | Cada actor y los casos de uso que hace |
| Datos | El diagrama de entidades (completo y parciales) y la ficha de cada entidad con sus operaciones y reglas |
| Pantallas | El mapa de navegación con los bocetos. Al abrir una pantalla se ve qué se puede hacer en ella: cada paso de caso de uso que ocurre allí, con sus reglas y sus alternativas |
| Casos de uso | El flujo dibujado y sus escenarios |
| Reglas y validaciones | Todas las reglas |
| Estados | El diagrama de estados de cada entidad que tiene ciclo de vida |
| Pendiente | Supuestos y preguntas abiertas, para confirmar, corregir o responder |

Las cajas de los diagramas se pueden mover; su posición es de la persona y se guarda con la
especificación.

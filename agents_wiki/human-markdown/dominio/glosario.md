---
description: Las palabras de human-markdown (especificación, entidad, regla, revisado, petición…) y qué significan
---

# Glosario

- **Acción de pantalla**: una operación de entidad que se hace en una pantalla, con cuándo se lanza (al cargar, al pulsar «Buscar»…). La declara el boceto de la pantalla; la operación sigue siendo de su entidad, con sus validaciones y reglas. Un paso de un caso de uso solo puede disparar las acciones de la pantalla en la que ocurre.
- **Actor**: quien usa el sistema que se especifica. Puede ser una persona o un sistema externo sin pantallas (como VISA).
- **Agente**: Claude Code abierto en un panel de herdr. Escribe la especificación y el diseño y atiende las peticiones de cambio.
- **Alternativa**: camino de un caso de uso que no es el principal ni el fallo de una regla (cancelar, volver…). Se numera con el paso del que sale y una letra desde la b (`2b`).
- **Breadboard**: flujo entre pantallas: qué lugares hay, qué se puede hacer en cada uno y adónde lleva. No dice nada del aspecto.
- **Campo calculado (`CC`)**: valor de una entidad que pone el sistema y nadie escribe.
- **Caso de uso (`CU-nn`)**: lo que hace un actor paso a paso, con las pantallas por las que pasa y la operación que dispara cada paso. Cada paso ocurre en una pantalla y solo dispara una acción de esa pantalla.
- **Cola**: lo que tiene en lugar de pantalla un actor sin pantallas: las peticiones que deja, atendidas una tras otra.
- **Diagrama parcial**: subconjunto con nombre de las entidades o de las pantallas, para cuando el diagrama completo no se entiende.
- **Diseño**: `design/design.md`. Cuenta cómo se construye lo especificado: tecnologías, C4, clases, datos, secuencias, estados, decisiones y cobertura de requisitos.
- **Entidad**: concepto de la especificación con sus campos, relaciones y operaciones, como una clase.
- **Escenario (`ESC-nn`)**: un caso de uso contado con datos concretos. Es la definición de «hecho».
- **Especificación (spec)**: `spec/spec.md`. Cuenta qué hay que construir. Es la fuente de verdad: la app solo la enseña.
- **Fuente de verdad**: el markdown (`spec.md`, `design.md`). Todo cambio se hace primero en él.
- **Huella**: resumen del texto de una pieza revisada. Si el texto cambia, la huella no coincide y la marca de revisado cae.
- **Intención**: `intent.md`. Lo que escribe la persona, sin formato, para que el agente haga la especificación.
- **Operación**: lo que se puede hacer con una entidad (`Cuenta · Crear`). Las básicas son Crear, Leer, Modificar y Borrar; lo que no se declara no se permite.
- **Panel**: el sitio de herdr donde está abierto un agente. Se identifica con un id como `w11:p2`.
- **Pantalla (`P-nn`)**: boceto de baja fidelidad (wireframe) de una pantalla del sistema que se especifica, con adónde lleva cada botón y sus acciones de pantalla.
- **Pendiente**: los supuestos y las preguntas abiertas que la persona aún tiene que decidir.
- **Persona**: quien usa la app: escribe la intención, revisa y pide cambios.
- **Petición de cambio**: lo que la persona pide al agente desde la app sobre una pieza concreta, con la ruta de esa pieza.
- **Pieza**: cualquier cosa de la especificación que se puede señalar, revisar o pedir que cambie (entidad, regla, pantalla, paso…).
- **Pregunta abierta (`Q-nn`)**: algo que el agente no pudo decidir y la persona tiene que responder.
- **Regla de negocio (`RN`)**: lo que el sistema hace después de una operación aceptada. Nunca bloquea.
- **Regla de pantalla (`RUI`)**: regla que solo cambia lo que se ve.
- **Requisito (`R-nn`)**: lo que tiene que cumplir el sistema, con prioridad `imprescindible`, `deseable` o `fuera de alcance`.
- **Restricción (`RES`)**: regla de una entidad que se cumple siempre.
- **Revisado**: marca que pone la persona en una pieza para decir que la ha revisado. Cubre solo lo escrito en esa pieza.
- **Robot (🤖)**: el botón para hablar con el agente. No se usa para nada más.
- **Supuesto (`S-nn`)**: algo que el agente decidió sin preguntar. La persona lo confirma o lo corrige.
- **Validación (`VAL`)**: regla que se comprueba antes de una operación. Si falla no cambia nada y se ve su mensaje.
- **Vista**: cada apartado de la app (Datos, Pantallas, Casos de uso…). En `spec.json`, también lo que ha hecho la persona: marcas de revisado, posiciones de los diagramas y pendientes decididos.
- **Wireframe**: ver Pantalla.

---
description: Cómo pide la persona un cambio sobre un artefacto concreto desde la app y qué le llega al agente
---

# Petición de cambio

La persona pide cambios **desde la propia vista**, sin tener que explicar a qué se refiere: la app
sabe qué está mirando y se lo manda al agente junto con la petición.

## En la app

- **El robot 🤖 es siempre el botón para hablar con el agente.** No se usa para nada más y ningún
  otro botón lleva ese icono.
- Al pasar el ratón por casi cualquier artefacto (entidad, campo, regla, requisito, pantalla,
  operación, paso, escenario, estado, título) aparece un robot en su esquina. Hay además un robot
  fijo para peticiones sobre la vista entera. En la vista Progreso no sale ninguno.
- En los chips (las etiquetas pequeñas que llevan a otro artefacto) no sale nunca.
- Al pulsarlo se abre un diálogo con:
  - el **agente destino**: el panel de herdr donde está (p. ej. `w11:p2`). Lo fija quien arranca
    la app y la persona solo lo ve: no lo escribe ni lo cambia en cada petición;
  - **sobre qué** es la petición, como una ruta de fuera a dentro:
    `vista «Entidades» › entidad Cuenta › campos de Cuenta › campo id`;
  - un campo para **escribir el cambio**;
  - el botón **Enviar** (también con Ctrl+Enter).
- Si el agente está esperando un permiso, herdr rechaza la petición y la app lo avisa en el
  diálogo, que se queda abierto; si herdr falla por otra causa, también se cuenta ahí.

## Lo que le llega al agente

Un texto con:

- desde qué vista se pide;
- cuál es la fuente de verdad (`spec/spec.md`) y que solo hay que cambiar lo afectado;
- **dónde**: la ruta del artefacto (`vista «Entidades» › entidad Cuenta › campos de Cuenta › campo id`),
  o solo la vista si se pide sobre la vista entera;
- **la petición**, tal cual la escribió la persona (`que el id se llame identificador`), en una o
  varias líneas.

El agente cambia primero el markdown y toca solo lo afectado.

Confirmar o corregir un supuesto, o responder una pregunta, también se manda al agente como una
petición.

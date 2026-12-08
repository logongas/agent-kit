---
description: Cómo se pasa de la intención de una persona a una especificación y a un diseño, iterando sobre lo que se ve en la app
---

# Flujo de trabajo

human-markdown sirve para que una persona entienda de un vistazo lo que se va a construir
(pantallas, flujos, datos, reglas) y lo corrija **antes** de escribir código.

```
intención ──▶ especificación ──▶ diseño
(persona)     (agente, se itera)  (agente, se itera)
```

1. **Intención.** La persona escribe `intent.md`: qué quiere, para quién, qué problemas resuelve,
   ideas sueltas. Sin formato obligatorio.
2. **Especificación.** El agente la convierte en `spec/spec.md` (ver
   [Especificación](especificacion.md)).
3. **Revisión e iteración.** La persona abre la especificación en la app, la recorre, marca lo que
   ha [revisado](revisado.md) y pide cambios sobre cualquier artefacto con una
   [petición de cambio](peticion-de-cambio.md). El agente cambia el markdown y la app enseña el
   resultado. Se repite hasta que la persona da la especificación por cerrada. Es el agente quien
   levanta la app y le da a la persona la dirección para abrirla; al acabar la revisión, la para.
4. **Diseño.** Con la especificación cerrada, el agente escribe `design/design.md`: tecnologías,
   C4, modelo de dominio, datos, flujos, estados, decisiones y qué requisito cubre cada parte. Se
   itera igual que la especificación.

## Principios

- **El markdown es la fuente de verdad; la app es una vista.** Todo cambio se hace primero en
  `spec.md` o `design.md`. La app no guarda ninguna información de la especificación que no esté
  en el markdown.
- **El agente pregunta antes de inventar.** Lo que no puede saber lo pregunta; lo que supone sin
  preguntar lo deja escrito como supuesto, para que la persona lo confirme o lo corrija.
- **Cambios mínimos.** Al iterar, el agente toca solo lo afectado por la petición.
- **Trazabilidad.** Cada requisito tiene un identificador (`R-nn`) y todo lo demás dice qué
  requisitos cubre.
- **Solo la persona revisa.** El agente nunca marca nada como revisado.

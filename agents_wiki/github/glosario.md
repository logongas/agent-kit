---
description: Las palabras de github/ con un sentido propio (columna, issue status, kanban, tarjeta) y qué significan
---

# Glosario

- **Columna**: cada una de las opciones del campo de selección única de un proyecto (`Status` por defecto), que es como la interfaz de GitHub las enseña. En la API y en el código de `github-kanban.sh` son «opciones» (`OPT_*`). Cambiarlas no mueve las tarjetas mientras las que se conservan se manden con su `id` ([ADR-03](ADR.md)).
- **Issue status**: el estado de planificación de un issue, de la lista (`planningStatuses`) que tiene cada repositorio. No es el `state` del issue (abierto o cerrado) ni la columna de un kanban. Lo gestiona [`github-issue.sh status`](github-issue.md).
- **Kanban**: un proyecto v2 de GitHub visto como un tablero: sus columnas son las opciones de un campo de selección única y sus tarjetas son los issues del repositorio que están en el proyecto. Lo gestiona [`github-kanban.sh`](github-kanban.md).
- **Tarjeta**: un item de un proyecto cuyo contenido es un issue del repositorio con el que se trabaja; está en una columna o sin ella (`(none)` en texto, `null` en JSON). Los pull requests, los borradores y los issues de otros repositorios que haya en el proyecto no son tarjetas ([ADR-05](ADR.md)). En el código de `github-kanban.sh` son `CARD_*` y, en la API, «items».

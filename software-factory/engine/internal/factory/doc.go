// Package factory es el bucle del Engine: arranca la factoría y, vuelta a vuelta, elige un issue
// del tablero y lo lleva por las fases del Brain con agentes en sandboxes. main
// la usa por Factory y le da los managers ya hechos (Managers): lo que hace con el issue en GitHub y
// con su tablero pasa por managers/issues, con el clon por managers/workspace, con los sandboxes por
// managers/sandboxes y lo que repite por infra.Retrier. De github, git y sbx solo usa tipos y
// errores.
//
// Lo que no se ve en el código:
//
//   - El estado de cada issue es la columna de su tarjeta en el tablero, y el resto sale de git y de
//     la telemetría: el Engine no recuerda nada entre vueltas.
//   - El tablero manda y el issue status es un reflejo de la columna: si no se puede poner, se
//     apunta y se sigue. Por eso sincronizar el tablero no va dentro de infra.
package factory

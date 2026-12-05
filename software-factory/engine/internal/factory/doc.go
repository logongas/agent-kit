// Package factory es el bucle del Engine: arranca la factoría y, vuelta a vuelta, elige un issue
// del tablero y lo lleva por las fases del Brain con agentes en sandboxes (especificación §6). main
// la usa por Factory, y ella usa github.Client y sandbox.Sandboxes por las interfaces de esos
// paquetes.
//
// Lo que no se ve en el código:
//
//   - El estado de cada issue es la columna de su tarjeta en el tablero, y el resto sale de git y de
//     la telemetría: el Engine no recuerda nada entre vueltas (arquitectura §4).
//   - El tablero manda y el issue status es un reflejo de la columna: si no se puede poner, se
//     apunta y se sigue (especificación §5). Por eso sincronizar el tablero no va dentro de infra.
package factory

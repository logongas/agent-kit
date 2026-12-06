// Package telemetry escribe y lee el telemetria.jsonl de un issue (el formato de la versión en
// bash, versión 1, con los cambios que cuenta telemetry.md de la wiki) y saca de él la siguiente
// vuelta, los fallos seguidos y las vueltas para el tope, y el bloque de telemetría del comentario
// «Cerrado».
//
// El fichero es la única memoria entre vueltas: el tope y los fallos se cuentan con él, así que un
// reinicio del Engine no cambia lo que se hace con un issue. Las cuentas siguen el orden del
// fichero, en el que solo se añade al final, y no inicio_ms, que depende del reloj.
package telemetry

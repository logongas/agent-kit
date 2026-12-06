// Package workspace es el manager del clon del Engine: el clon del repositorio en el host, que la
// fábrica prepara y arregla (clone.go), con las ramas issue-N y la de desarrollo (branches.go), lo
// que se sube a ellas (push.go), los commits de las sesiones y el squash del cierre (commits.go),
// el merge de la rama de desarrollo en el host (merge.go) y la comprobación de un conflicto que
// la persona dice haber resuelto (conflict.go).
//
// Recibe números de issue, ramas, SHA y valores, y devuelve lo que la vuelta guarda; no sabe nada de
// la vuelta. Lo que tiene que repetir por la infraestructura lo repite con la función Retry que le
// da quien lo crea.
package workspace

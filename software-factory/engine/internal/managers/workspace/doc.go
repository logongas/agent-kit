// Package workspace es el manager del repositorio de la factoría en el host: el clon, que se queda
// siempre en la rama de desarrollo y que la fábrica prepara y arregla (clone.go), y el worktree de
// cada issue, en <carpeta_trabajo>/clon-wt-issue_<N>_<slug> (worktree.go). Todo lo que toca el
// remoto, la rama de desarrollo o hace merges va por git-manager (issue.go); las lecturas y la
// escritura local del worktree, por git.Local.
//
// La rama de un issue es issue_<N>_<slug>, con el slug del título que tenía al crearla: después se
// la encuentra por el número (branches.go).
//
// Recibe números de issue, ramas, SHA y valores, y devuelve lo que la vuelta guarda; no sabe nada de
// la vuelta. Lo que tiene que repetir por la infraestructura lo repite con la función Retry que le
// da quien lo crea.
package workspace

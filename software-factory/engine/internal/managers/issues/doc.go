// Package issues es el manager de los issues: lo que la factoría hace con el issue en GitHub y con
// su tablero, en términos de la fábrica. El tablero (board.go) habla de estados del issue (Backlog,
// Pending, una fase...) y no de las columnas de GitHub, y mueve la tarjeta de un issue (Move). Los
// comentarios que publica la fábrica (publish.go) se deduplican por su texto, la etiqueta «agente
// trabajando» (label.go) marca el issue en el que hay un agente, las rondas (rounds.go) se leen de
// los comentarios, y el cierre en GitHub (close.go) y la cuenta del token y los permisos
// (account.go) son lo que la fábrica necesita de GitHub para ellos.
//
// Recibe números de issue y valores, y devuelve lo que la vuelta guarda; no sabe nada de la vuelta.
// Lo que tiene que repetir por la infraestructura lo repite con la función Retry que le da quien lo
// crea.
package issues

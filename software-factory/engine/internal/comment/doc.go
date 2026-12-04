// Package comment pone y lee las marcas de los comentarios que la fábrica publica en GitHub, y
// compone sus textos. De las marcas sale el estado de las rondas, sin que el Engine guarde nada
// propio (especificación §6.3 y §6.6).
//
// Un comentario de la fábrica empieza por la línea Mark; el de una ronda lleva además la marca de
// ronda en la segunda línea, y solo ahí se busca: una marca citada en otro sitio no es una marca.
// Los textos que no escribe el Engine pasan por Sanitize, que les quita todo "<!--", para que nunca
// puedan parecer una marca. Los textos se manejan siempre sin marcas: las ponen Publish y Round y
// las quita Strip.
package comment

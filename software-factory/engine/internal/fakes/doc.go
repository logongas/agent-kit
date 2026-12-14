// Package fakes son los dobles de prueba compartidos del Engine: GitHub, que implementa
// github.Client en memoria; Sandboxes, que hace de agent-sandbox sin VM; y los helpers de git que
// necesitan las pruebas. De git-manager no hay doble: GitManagerPath da el de verdad.
//
// Está fuera de las capas y es código de producción solo porque lo importan las pruebas de varios
// paquetes: solo lo pueden importar los *_test.go (depguard y la prueba de arquitectura lo vigilan).
package fakes

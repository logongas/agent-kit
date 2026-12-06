// Package fakes son los dobles de prueba compartidos del Engine: GitHub, que implementa
// github.Client, y Sandboxes, que implementa sandboxes.Sandboxes, los dos en memoria o en carpetas
// temporales, y los helpers de git que necesitan.
//
// Está fuera de las capas y es código de producción solo porque lo importan las pruebas de varios
// paquetes: solo lo pueden importar los *_test.go (depguard y la prueba de arquitectura lo vigilan).
package fakes

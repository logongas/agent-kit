package telemetry

// Log es el telemetria.jsonl de un issue. Lo usa factory.
type Log interface {
	// Append añade l al final del fichero en una sola línea, y crea el fichero (0600) si no
	// existe. fecha se escribe en segundos, como en la versión en bash. Devuelve el error de
	// codificar la línea o de abrir, escribir o cerrar el fichero.
	Append(l Line) error
	// Lines devuelve las líneas del fichero en su orden, saltándose las que no son un objeto JSON
	// válido o tienen un campo de otro tipo (una escritura cortada, una edición a mano). Los
	// campos desconocidos se aceptan, porque el formato puede crecer. Un fichero que no existe no
	// tiene líneas; cualquier otro error al leerlo se devuelve.
	Lines() ([]Line, error)
}

package lock

// Lock es un cerrojo flock cogido. Lo usa main para el del repositorio.
type Lock interface {
	// Release suelta el cerrojo cerrando su fichero, que no se borra. Devuelve el error de cerrarlo.
	// Si el proceso muere sin llamarlo, el cerrojo se suelta igual.
	Release() error
}

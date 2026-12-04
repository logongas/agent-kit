package lock

// Lock es un cerrojo flock cogido. Lo usan main (el del repositorio) y factory (los del daemon de
// sbx y de la plantilla).
type Lock interface {
	// Release suelta el cerrojo cerrando su fichero, que no se borra. Devuelve el error de cerrarlo.
	// Si el proceso muere sin llamarlo, el cerrojo se suelta igual.
	Release() error
}

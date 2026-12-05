package factory

import "context"

// Factory es la factoría de un repositorio. La usa main.
type Factory interface {
	// Start prepara la factoría (especificación §6.1, pasos 3-9): comprueba la máquina y el token,
	// deja el clon en la rama de desarrollo igual que origin, espera a que cuadre lo que se arregla
	// sin relanzar, avisa de lo que conviene arreglar y deja listos el tablero, la etiqueta y la
	// plantilla. Solo devuelve un error fatal (main sale con 1), el de ctx o, con --run-once, uno
	// que dice que tendría que esperar (main sale con 1).
	Start(ctx context.Context) error
}

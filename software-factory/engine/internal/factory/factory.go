package factory

import "context"

// Factory es la factoría de un repositorio. La usa main.
type Factory interface {
	// Start prepara la factoría: comprueba las órdenes instaladas y el token,
	// deja el clon en la rama de desarrollo igual que origin, espera a que cuadre lo que se arregla
	// sin relanzar, avisa de lo que conviene arreglar y deja listos el tablero, la etiqueta y los
	// skills de los agentes. Solo devuelve un error fatal (main sale con 1), el de ctx o, con --run-once, uno
	// que dice que tendría que esperar (main sale con 1).
	Start(ctx context.Context) error

	// Run es el bucle, tras Start: vuelta a vuelta elige un issue y lo trabaja.
	// No se para con los errores: un fallo de infraestructura espera y repite, y un fallo del issue
	// cuenta en él. Devuelve nil con la parada y, con --run-once, nil tras una vuelta o el error que
	// dice que tendría que esperar (main sale con 1).
	Run(ctx context.Context) error
}

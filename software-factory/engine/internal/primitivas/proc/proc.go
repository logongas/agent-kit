package proc

import "context"

// Runner lanza órdenes del host. Lo usan las integraciones, los managers y main.
type Runner interface {
	// Run lanza c en su propio grupo de procesos, con /dev/null como entrada si c.Stdin es nil, y
	// espera a que acabe. Si vence c.Limit o se cancela ctx, manda SIGTERM al grupo y, pasado
	// c.Grace, SIGKILL. Al volver, manda SIGKILL al grupo: lo que siga vivo y quiera seguir tiene
	// que haber salido de él (setsid). Después de salir la orden, espera a que se cierren stdout y
	// stderr como mucho max(c.Grace, 1 s); lo que escriba después un proceso que salió del grupo se
	// pierde.
	//
	// Errores, todos con el Result relleno: si se cancela ctx, uno que envuelve ctx.Err(); si vence
	// c.Limit, uno que lo dice, sea cual sea el código (Result.LimitHit lo marca); si no, con un
	// código distinto de 0, *ExitError. Si no se puede lanzar, o ctx ya estaba cancelado y no se ha
	// lanzado, un error sin Result. Limit cuenta hasta que vuelve Wait, también la espera a las
	// tuberías: si vence en ella, es el error de Limit aunque la orden ya hubiera acabado.
	Run(ctx context.Context, c Cmd) (Result, error)
	// LookPath busca name en el PATH y devuelve su ruta, o un error si no está.
	LookPath(name string) (string, error)
}

package sandbox

import (
	"context"
	"io"
	"time"
)

// Sandboxes son los sandboxes de sbx de esta factoría: los que llevan su prefijo y tienen como
// workspace el clon del Engine. Lo usan main y factory.
//
// Todas las órdenes van con --no-input y sin terminal. Un fallo de las órdenes propias de sbx (todas
// salvo la que lanza Run dentro del sandbox): no poder lanzarlo, un código distinto de 0, pasar el
// límite de una orden corta o una salida que no se entiende, da un error que envuelve
// ErrUnavailable, salvo si se ha cancelado ctx: entonces el error envuelve el de ctx y no
// ErrUnavailable, porque es una parada y no infraestructura.
type Sandboxes interface {
	// Ours devuelve los sandboxes con el prefijo de la factoría y con el clon como primer
	// workspace. Los demás no se tocan nunca.
	Ours(ctx context.Context) ([]Info, error)
	// Exists dice si hay un sandbox llamado name. Que no exista no es error; que sbx no responda,
	// sí (ErrUnavailable): así se distingue un fallo del issue de uno de infraestructura.
	Exists(ctx context.Context, name string) (bool, error)
	// Run lanza args en el clon del sandbox name con el límite limit, dentro del sandbox, y copia
	// su salida a out y errw. El código de la orden vuelve en Exit.Code, sin error. Si pasa el
	// límite, Exit.TimedOut y para el sandbox; si no puede pararlo, devuelve el Exit y ese error.
	// Si sbx no ha podido lanzar la orden (125, p. ej. porque el sandbox no existe), un error que
	// envuelve ErrUnavailable.
	Run(ctx context.Context, name string, limit time.Duration, out, errw io.Writer, args ...string) (Exit, error)
	// Wake arranca el sandbox name si estaba parado, lo que vuelve a crear en el clon su remoto
	// sandbox-<name>. Si el sandbox no existe, ErrUnavailable.
	Wake(ctx context.Context, name string) error
	// Stop para el sandbox name. Si no existe, no hace nada.
	Stop(ctx context.Context, name string) error
	// Remove quita las reglas de red añadidas al sandbox name y después lo borra. Si no existe, no
	// es error: se quitan igual sus reglas.
	Remove(ctx context.Context, name string) error
}

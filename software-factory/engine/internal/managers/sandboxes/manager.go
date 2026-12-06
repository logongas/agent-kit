package sandboxes

import (
	"context"
	"log/slog"

	"github.com/logongas/agent-kit/software-factory/engine/internal/managers/infra"
	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/lock"
)

// LockDir es la carpeta de los cerrojos de la máquina, los del daemon de sbx y los de la plantilla.
const LockDir = lock.Dir

// Retry repite op, que hace what, mientras falle por la infraestructura: es infra.Retrier.Do armado
// con el log y las opciones de ahora. Lo pone quien crea el Manager, que es quien tiene --run-once.
type Retry func(ctx context.Context, what string, op func(context.Context) error) error

// Manager es lo que la factoría hace con los sandboxes sobre los de Sandboxes: el daemon de sbx y
// sus cerrojos, las órdenes de una vuelta con la regla de ADR-03 de agents_wiki/software-factory/managers/infra/ADR.md (BoxErr),
// la plantilla y la limpieza. Lleva embebidas las órdenes de Sandboxes, que la vuelta lanza tal
// cual dentro de su operación de infra.
//
// Implementa infra.Daemon: el cerrojo compartido del daemon, que una vuelta tiene de principio a
// fin, y su reinicio. No es seguro para varias goroutines: es de una sola vuelta.
type Manager struct {
	Sandboxes
	prefix  string // el de Prefix: lo que distingue los sandboxes de esta factoría
	lockDir string // los cerrojos de la máquina
	log     *slog.Logger
	retry   Retry
	shared  lock.Lock // el cerrojo compartido del daemon de sbx, mientras la vuelta lo tiene
}

var _ infra.Daemon = (*Manager)(nil)

// NewManager devuelve el Manager de los sandboxes boxes de la factoría de nombre con prefix (el de
// Prefix), con los cerrojos de la máquina en lockDir (LockDir), que apunta lo que hace en log y
// repite con retry lo que tiene que repetir.
func NewManager(boxes Sandboxes, prefix, lockDir string, log *slog.Logger, retry Retry) *Manager {
	return &Manager{Sandboxes: boxes, prefix: prefix, lockDir: lockDir, log: log, retry: retry}
}

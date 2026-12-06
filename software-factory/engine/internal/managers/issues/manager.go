package issues

import (
	"context"
	"log/slog"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/protocolos/brain"
)

// Retry repite op, que hace what, mientras falle por la infraestructura: es infra.Retrier.Do armado
// con el log y las opciones de ahora. Lo pone quien crea el Manager, que es quien tiene --run-once.
type Retry func(ctx context.Context, what string, op func(context.Context) error) error

// Config es lo que el Manager necesita saber del repositorio y del Brain.
type Config struct {
	Repo  github.Repo // el repositorio: el proyecto del tablero se llama como él
	Brain brain.Brain // sus fases son las columnas del tablero entre Pendiente y Hecho
}

// Manager es lo que la factoría hace con el issue en GitHub y con su tablero. Guarda el tablero que
// dejó EnsureBoard (o el que rehizo boardOp) y la cuenta del token que dejó SetAccount.
//
// No es seguro para varias goroutines: es de una sola vuelta.
type Manager struct {
	gh      github.Client
	cfg     Config
	log     *slog.Logger
	retry   Retry
	board   github.Board
	account github.Account
}

// New devuelve el Manager de los issues de cfg.Repo en gh, que apunta lo que hace en log y repite
// con retry lo que tiene que repetir. El tablero no está hasta EnsureBoard, ni la cuenta hasta
// SetAccount.
func New(gh github.Client, cfg Config, log *slog.Logger, retry Retry) *Manager {
	return &Manager{gh: gh, cfg: cfg, log: log, retry: retry}
}

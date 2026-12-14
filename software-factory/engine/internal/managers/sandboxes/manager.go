// Package sandboxes es lo que la factoría hace con las VM de agent-sandbox, una por agente: deja en
// disco los skills del Brain (skills.go), lanza cada agente y cada verificación repitiendo lo que
// falla por la infraestructura (manager.go y attempts.go), da la orden de la verificación del cierre
// y comprueba que la máquina está lista (machine.go). Las VM las crea y las borra agent-sandbox.sh
// (integraciones/agentsandbox): aquí no se les pone nombre, ni se preparan, ni se limpian.
package sandboxes

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
)

// Retry repite op, que hace what, mientras falle por la infraestructura: es infra.Retrier.Do armado
// con el log y las opciones de ahora. Lo pone quien crea el Manager, que es quien tiene --run-once.
type Retry func(ctx context.Context, what string, op func(context.Context) error) error

// Manager es lo que la factoría hace con las VM. Lleva embebidas las órdenes de Agents que la
// factoría usa tal cual (VerifyCommand, ReadExecResult y CheckSetup); Run y Exec son los del
// Manager, que repiten.
type Manager struct {
	Agents
	log   *slog.Logger
	retry Retry
}

// NewManager devuelve el Manager que lanza los agentes con agents, apunta lo que hace en log y
// repite con retry lo que tiene que repetir.
func NewManager(agents Agents, log *slog.Logger, retry Retry) *Manager {
	return &Manager{Agents: agents, log: log, retry: retry}
}

// Run es Agents.Run repitiéndolo mientras falle por la infraestructura (ErrUnavailable). La cuota
// agotada (ErrQuota) y el uso incorrecto (ErrUsage) no se repiten.
//
// Cada intento empieza con s.Output sin usar: lo que dejó el anterior se guarda en
// <s.Output>-intento-N. s.Log, en cambio, recibe seguida la salida de todos.
//
// El RunResult, también con error, junta lo de todos los intentos que han dejado result.json: la
// telemetría se suma, GitCommit es el del primero y Commits son los de todos; el resto (Status,
// StructuredOutput, GitCommitEnd...) es lo del último.
func (m *Manager) Run(ctx context.Context, s RunSpec) (RunResult, error) {
	var total RunResult
	err := m.retry(ctx, "lanzar el agente", func(ctx context.Context) error {
		if err := m.keepPrevious(s.Output); err != nil {
			return err
		}
		result, err := m.Agents.Run(ctx, s)
		total = addAttempt(total, result)
		return err
	})
	return total, err
}

// Exec es Agents.Exec repitiéndolo mientras falle por la infraestructura (ErrUnavailable), como
// Run: cada intento empieza con s.Output sin usar y s.Log recibe seguida la salida de todos. El
// ExecResult es el del último.
func (m *Manager) Exec(ctx context.Context, s ExecSpec) (ExecResult, error) {
	var last ExecResult
	err := m.retry(ctx, "lanzar la verificación", func(ctx context.Context) error {
		if err := m.keepPrevious(s.Output); err != nil {
			return err
		}
		result, err := m.Agents.Exec(ctx, s)
		last = result
		return err
	})
	return last, err
}

// keepPrevious aparta la carpeta de resultados output de un intento anterior, si tiene algo, al
// primer <output>-intento-N libre: agent-sandbox la exige nueva o vacía.
func (m *Manager) keepPrevious(output string) error {
	entries, err := os.ReadDir(output)
	if errors.Is(err, fs.ErrNotExist) || (err == nil && len(entries) == 0) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("mirar la carpeta de resultados: %w", err)
	}
	for n := 1; ; n++ {
		kept := fmt.Sprintf("%s-intento-%d", output, n)
		switch _, err := os.Lstat(kept); {
		case errors.Is(err, fs.ErrNotExist):
			if err := os.Rename(output, kept); err != nil {
				return fmt.Errorf("guardar la carpeta de resultados del intento anterior: %w", err)
			}
			m.log.Info("guardados los resultados del intento anterior", "carpeta", kept)
			return nil
		case err != nil:
			return fmt.Errorf("mirar %s: %w", kept, err)
		}
	}
}

package infra

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/agentsandbox"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/git"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/gitmanager"
)

// ErrWouldWait es lo que devuelve la factoría con --run-once cuando tendría que esperar, envuelto
// con el motivo: main lo apunta y sale con 1.
var ErrWouldWait = errors.New("con --run-once no se espera")

// ErrQuota es la cuota de Claude agotada: la vuelta acaba con su línea
// final cuota y Run espera antes de la siguiente. Es el mismo error que agentsandbox.ErrQuota.
var ErrQuota = agentsandbox.ErrQuota

// Failure es el fallo de una vuelta en un issue: lo que es culpa del issue
// y no de la máquina. Cuenta para fallos_max y no se reintenta en la vuelta.
type Failure struct {
	Reason string // el motivo de la línea de vuelta
}

// Error es el motivo del fallo.
func (e *Failure) Error() string { return e.Reason }

// AsFailure hace de err un *Failure si no es infraestructura conocida, ErrQuota, ErrWouldWait ni la
// parada: con el issue elegido, todo error sin clase es un fallo de la vuelta, y así ninguno deja
// el issue repitiéndose para siempre fuera de la cuenta de fallos.
func AsFailure(err error) error {
	if err == nil || Classify(err) != ClassIssue || errors.As(err, new(*Failure)) {
		return err
	}
	return &Failure{Reason: err.Error()}
}

// StartupError es un error de Start que no está en la lista de la infraestructura (un
// *github.PermanentError de la etiqueta, los skills del Brain que no se pueden escribir...) pero
// espera como ella: al arrancar no hay issue al que culpar, y solo paran checkFatal y el git local
// del clon.
type StartupError struct{ Err error }

// Error es el texto del error de fondo.
func (e *StartupError) Error() string { return e.Err.Error() }

// Unwrap da el error de fondo.
func (e *StartupError) Unwrap() error { return e.Err }

// Class es lo que se hace con un error.
type Class int

// Las clases de error.
const (
	ClassIssue Class = iota // con el issue elegido, un fallo de la vuelta (*Failure)
	ClassInfra              // infraestructura: se repite la operación
	ClassStop               // la parada, ErrWouldWait o ErrQuota: sube tal cual
)

// Classify dice de qué clase es err. La infraestructura es una lista cerrada: lo que no está en
// ella es del issue. Los errores de la parada no llevan ninguna marca de la lista: el adaptador de
// GitHub da entonces el ctx.Err(), y el límite vencido de una orden es github.ErrUnavailable, sin
// context.DeadlineExceeded.
func Classify(err error) Class {
	switch {
	case errors.Is(err, ErrWouldWait), errors.Is(err, ErrQuota):
		return ClassStop
	case errors.Is(err, github.ErrUnavailable),
		errors.As(err, new(*github.RateLimitError)),
		errors.As(err, new(*github.BoardGoneError)), // boardOp de managers/issues ya ha rehecho el tablero una vez
		errors.As(err, new(*git.RemoteError)),
		errors.Is(err, git.ErrLimit),
		// Los demás errores de git-manager, también el push rechazado, son del issue.
		errors.Is(err, gitmanager.ErrUnavailable),
		// También el proyecto ocupado y la VM parada desde fuera.
		errors.Is(err, agentsandbox.ErrUnavailable),
		errors.As(err, new(*StartupError)):
		return ClassInfra
	case errors.Is(err, context.Canceled), errors.Is(err, context.DeadlineExceeded):
		return ClassStop
	}
	return ClassIssue
}

// unrepeatable da el *Failure de un error de GitHub o de git-manager que repetir no arregla, envuelto con
// la operación what para el log. Los demás errores salen tal cual.
func unrepeatable(what string, err error) error {
	if e, ok := errors.AsType[*github.PermanentError](err); ok {
		return fmt.Errorf("%s: %w", what, &Failure{Reason: e.Error()})
	}
	if e, ok := errors.AsType[*gitmanager.PushRefusedError](err); ok {
		return fmt.Errorf("%s: %w", what, &Failure{Reason: "push rechazado por GitHub: " + strings.Join(e.Lines, "\n")})
	}
	return err
}

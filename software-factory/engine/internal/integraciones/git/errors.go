package git

import (
	"errors"
	"fmt"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/primitivas/proc"
)

// RemoteError es un fallo de red o de autenticación contra GitHub en una orden que habla con el
// remoto: es infraestructura, y quien llama repite la operación.
type RemoteError struct {
	Cmd string // la orden, sin el entorno
	Err error
}

func (e *RemoteError) Error() string { return e.Cmd + ": " + e.Err.Error() }

func (e *RemoteError) Unwrap() error { return e.Err }

// ErrLimit es una orden git que ha pasado su límite: es infraestructura
// (un límite de una orden corta), también en las órdenes que hablan con el
// remoto. No es *RemoteError: una orden local colgada no es un fallo de la red ni del token.
var ErrLimit = errors.New("pasó el límite")

// ErrSeveralBranches es un issue con más de una rama issue_<n>_* en origin: el Engine no elige.
var ErrSeveralBranches = errors.New("varias ramas del issue")

// cmdError da contexto al error de la orden cmd. El límite vencido se mira antes que nada: la
// salida de una orden cortada a medias no dice nada fiable. Si la orden habla con el remoto
// (talksToRemote), un fallo de red o de autenticación es *RemoteError.
func cmdError(cmd string, talksToRemote bool, res proc.Result, err error) error {
	if res.LimitHit {
		// Sin envolver el de proc, que solo dice "git pasó el límite" y no lleva nada más.
		return fmt.Errorf("%s: %w de %s", cmd, ErrLimit, cmdLimit)
	}
	var exitErr *proc.ExitError
	if talksToRemote && errors.As(err, &exitErr) && isRemoteFailure(exitErr.Stderr) {
		return &RemoteError{Cmd: cmd, Err: err}
	}
	return fmt.Errorf("%s: %w", cmd, err)
}

// isRemoteFailure dice si stderr es de una orden que no ha podido hablar con el remoto. Son los
// textos de git con LC_ALL=C; "unable to access" cubre los errores de curl: conexión, DNS, TLS y
// las respuestas HTTP 5xx.
func isRemoteFailure(stderr string) bool {
	for _, s := range []string{
		"unable to access '",
		"Authentication failed for '",
		"could not read Username for '",
		"could not read Password for '",
		"RPC failed",
		"early EOF",
		"the remote end hung up unexpectedly",
	} {
		if strings.Contains(stderr, s) {
			return true
		}
	}
	return false
}

// isExitError dice si err es una orden git que ha acabado con un código distinto de 0 (no por el
// límite ni por ctx).
func isExitError(err error) bool {
	var exitErr *proc.ExitError
	return errors.As(err, &exitErr)
}

// isExit1 dice si err es una orden git que ha acabado con 1: en las que no cambian nada, es la
// respuesta «no» (merge-base --is-ancestor, rev-parse --verify --quiet, diff --quiet,
// symbolic-ref --quiet).
func isExit1(err error) bool {
	var exitErr *proc.ExitError
	return errors.As(err, &exitErr) && exitErr.Code == 1
}

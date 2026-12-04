package git

import (
	"errors"
	"fmt"
	"strings"

	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

// RemoteError es un fallo de red o de autenticación contra GitHub en una orden que habla con el
// remoto: es infraestructura (arquitectura §7), y quien llama repite la operación.
type RemoteError struct {
	Cmd string // la orden, sin el entorno
	Err error
}

func (e *RemoteError) Error() string { return e.Cmd + ": " + e.Err.Error() }

func (e *RemoteError) Unwrap() error { return e.Err }

// ErrLimit es una orden git que ha pasado su límite (arquitectura §8): es infraestructura
// (arquitectura §7, los límites de las órdenes cortas), también en las órdenes que hablan con el
// remoto. No es *RemoteError: un merge local colgado no es un fallo de la red ni del token.
var ErrLimit = errors.New("pasó el límite")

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

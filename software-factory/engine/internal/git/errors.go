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

// ErrRejected es un push que no es de avance rápido: alguien ha subido antes a esa rama. Quien
// llama decide si vuelve a intentarlo desde el principio.
var ErrRejected = errors.New("push rechazado")

// ErrEmptySquash es un SquashCommit sin nada que fusionar: factory mira si es un cierre cortado
// (especificación §6.5, paso 2).
var ErrEmptySquash = errors.New("nada que fusionar")

// PushRefusedError es un push que GitHub rehúsa por algo que no es el avance rápido: una
// protección de rama, un hook pre-receive o un cambio en .github/workflows/ sin el scope workflow.
// Repetirlo no lo arregla (especificación §6.9, decisión 45).
type PushRefusedError struct {
	Branch string
	Msg    string // el mensaje de GitHub: las líneas remote: y el motivo del rechazo
}

func (e *PushRefusedError) Error() string {
	return "GitHub rechaza el push a " + e.Branch + ": " + e.Msg
}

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
// symbolic-ref --quiet) o el conflicto
// (merge-tree).
func isExit1(err error) bool {
	var exitErr *proc.ExitError
	return errors.As(err, &exitErr) && exitErr.Code == 1
}

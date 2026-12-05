package sandbox

import (
	"context"
	"errors"
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/proc"
)

// ErrUnavailable es que ha fallado sbx, docker o una orden del Engine dentro del sandbox: un fallo
// del CLI de sbx o de docker (también su límite) o una salida suya que no se entiende, el 125 de la
// orden de Run, cualquier código distinto de 0 de Copy y de los guiones de git, y en BuildTemplate
// el tar de la imagen. factory lo reconoce con errors.Is y, en lo que trabaja sobre un sandbox,
// pregunta a Exists si es infraestructura o un fallo del issue (arquitectura §3.11 y §7).
var ErrUnavailable = errors.New("sbx, docker o una orden del Engine en el sandbox ha fallado")

// cliError da contexto al error de la orden cmd, de sbx o de docker. Con ctx cancelado es una
// parada, no infraestructura: sale sin ErrUnavailable.
func cliError(ctx context.Context, cmd string, err error) error {
	if ctx.Err() != nil {
		return fmt.Errorf("%s: %w", cmd, err)
	}
	return fmt.Errorf("%s: %w: %w", cmd, ErrUnavailable, err)
}

// exitOf convierte lo que devuelve proc al lanzar la orden cmd de Run en su Exit. El límite del
// host se mira antes que nada: proc da entonces su error de límite con cualquier código (sbx
// captura SIGTERM y puede salir con 0 o 143), y lo de dentro sigue vivo hasta que se pare el
// sandbox.
func exitOf(ctx context.Context, cmd string, res proc.Result, err error) (Exit, error) {
	exit := Exit{Code: res.ExitCode, Elapsed: res.Elapsed}
	if res.LimitHit {
		exit.TimedOut = true
		return exit, nil
	}
	if err == nil {
		return exit, nil
	}
	var exitErr *proc.ExitError
	if !errors.As(err, &exitErr) {
		return exit, cliError(ctx, cmd, err)
	}
	switch exitErr.Code {
	case 124:
		exit.TimedOut = true
	case 125:
		return exit, fmt.Errorf("%s: %w: %w", cmd, ErrUnavailable, err)
	}
	// Cualquier otro es el código de la orden. Un 137 sin el límite del host es un SIGKILL dentro,
	// no un timeout.
	return exit, nil
}

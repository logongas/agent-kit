package factory

import (
	"fmt"

	"github.com/logongas/agent-kit/software-factory/engine/internal/integraciones/github"
)

// unavailable es un error de GitHub de infraestructura (un 502) al hacer what.
func unavailable(what string) error {
	return fmt.Errorf("%s: %w: 502", what, github.ErrUnavailable)
}
